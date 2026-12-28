import { preload } from "react-dom";
import { optimizedUrl } from "@/lib/img";
import { redirect, notFound } from "next/navigation";
import { headers } from "next/headers";
import { RETURN_PATH_HEADER } from "@/lib/supabase/session-handoff";
import { createClient, getCachedUser } from "@/lib/supabase/server";
import { getBusinessBySlug, getFeaturedOffer, getMyMembership } from "@/lib/data/customer-app";
import { CustomerAppShell } from "@/components/customer/app-shell";
// CP-135: promo-QR campaign resumer (the required-waiver redirect it used
// to do is now the CP-137 server gate below).
import { CampaignResumer } from "@/components/customer/campaign-resumer";
// CP-137: the waiver gate is rendered IN PLACE of the app, server-side.
import { WaiverSignClient } from "@/components/customer/waiver-sign-client";
import { CelebrateWatcher } from "@/components/customer/celebrate-watcher";
import { PWAInstall } from "@/components/customer/pwa-install";
import { FeaturedOfferBanner } from "@/components/customer/featured-offer-banner";
// CP-86: business-wide announcement banner (manager-posted, dismissible).
import { AnnouncementBanner } from "@/components/customer/announcement-banner";
import { OfferRevealWatcher } from "@/components/customer/offer-reveal-watcher";
import { patternStyle, readableTextColor } from "@/lib/patterns";
import { designVars } from "@/lib/design-styles";
import { CustomerHeader } from "@/components/customer/customer-header";
import type { Business, Membership } from "@/lib/types/database";
// CP-153: house promos for the banner when nothing is featured.
import { buildHousePromos, type HousePromoFacts } from "@/lib/house-promos";
import { bookingEnabled } from "@/lib/booking";
import { presetSpec } from "@/lib/layout-presets";
// CP-193: med spas branch to their own frame right after enrollment.
import { isMedspaApp, medspaAppUrl } from "@/lib/medspa-app/route";
import { MedspaFrame } from "@/components/medspa-app/frame";
import { getMsProfile, getMsRewards } from "@/lib/medspa-app/data";
import { timed } from "@/lib/perf/launch";
import { isSocialOnly, needsSignupDetails } from "@/lib/social-account";

export const dynamic = "force-dynamic";

export default async function CustomerAppLayout({
  children, params,
}: { children: React.ReactNode; params: { business: string } }) {
  // CP-211: the launch path is two round trips, not six.
  //   1. session ‖ business — independent (the session usually comes from
  //      middleware's signed handoff, so it's free).
  //   2. everything that only needs business.id, in ONE concurrent batch:
  //      membership, waiver gate, billing, featured offer, promo facts.
  // The only real dependency kept sequential is enrollment: a brand-new
  // member is enrolled first, and the waiver gate is re-checked after it
  // (my_waiver_gate returns "ok" for a non-member, so a pre-enroll answer
  // can't be trusted for them).
  const [user, business] = await Promise.all([
    timed("layout:getUser", getCachedUser()),
    timed("layout:business", getBusinessBySlug(params.business)),
  ]);
  // One med spa guest app: guests and members alike go to the med spa app.
  const medspaApp = business ? medspaAppUrl(business, params.business) : null;
  if (medspaApp) redirect(medspaApp);
  // CP-45: slug-prefixed so path-based access (/<slug>/app, used by the
  // agency live preview + "Customer app" button) lands on this business's
  // login instead of 404ing. Subdomain access also resolves correctly.
  // CP-261: an email button (/app/rewards?redeem=…, /app/book?section=party) survives the sign-in:
  // the login page sends them back to ?next once they're in.
  if (!user) {
    const back = headers().get(RETURN_PATH_HEADER) ?? "";
    const ok = /^\/(?:[a-z0-9-]+\/)?app(?:[/?#]|$)/.test(back);
    redirect(`/${params.business}/login${ok ? `?next=${encodeURIComponent(back)}` : ""}`);
  }
  if (!business) notFound(); // CP-36: invalid slug → 404 instead of crash

  const supabase = createClient();
  const medspa = isMedspaApp(business);
  type GateRow = {
    state: "ok" | "needs_signature" | "awaiting_guardian";
    waiver_id: string | null; waiver_title: string | null;
    version_id: string | null; version_no: number | null;
    body_text: string | null; document_url: string | null;
    min_account_age: number | null; minors_enabled: boolean | null;
    guardian_email: string | null;
  };
  const fetchGate = () => timed("layout:waiver_gate", supabase.rpc("my_waiver_gate", { p_business_id: business.id }))
    .then(({ data }) => ((Array.isArray(data) ? data[0] : data) ?? null) as GateRow | null);

  // Fire the whole batch now; med spas skip the parts their frame doesn't use.
  const membershipP = timed("layout:membership", getMyMembership(business.id));
  // Med spa frame data (request-memoized): start it in this same wave so the
  // frame finds it ready instead of waiting a round trip after membership.
  if (medspa) { void getMsProfile(user.id); void getMsRewards(business.id); }
  const gateP = medspa ? null : fetchGate();
  const restP = medspa ? null : timed("layout:billing+offer+promo", Promise.all([
    supabase.rpc("membership_billing_public", { p_business_id: business.id }),
    getFeaturedOffer(business.id),
    // CP-153: one round-trip of live numbers for the banner's fallback lines
    // (returns nothing on a pre-CP-153 DB → banner simply hides as before).
    supabase.rpc("house_promo_facts", { p_business_id: business.id }),
  ]));

  // CP-89: enroll_member is a WRITE — only for brand-new members or a
  // membership missing its referral code, then re-fetch fresh (bypassing the
  // request memo, which would hand back the pre-enroll null).
  let membership: Membership | null = await membershipP;
  let enrolled = false;
  if (!membership || !membership.referral_code) {
    enrolled = !membership;
    // CP-333: a new Google/Apple account gives its phone and birthday before it joins, like everyone
    // else (one account per phone). Accounts with an email + password never enter this branch.
    if (!membership && !medspa && isSocialOnly(user)) {
      const { data: p, error } = await supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle();
      if (!error && needsSignupDetails(user, (p as { phone?: string | null } | null)?.phone)) redirect(`/${params.business}/signup?finish=1`);
    }
    await timed("layout:enroll", supabase.rpc("enroll_member", { p_user_id: user.id, p_business_id: business.id }));
    const { data: fresh } = await supabase.rpc("my_membership", { p_business_id: business.id });
    membership = ((fresh as Membership[] | null)?.[0] ?? null);
  }
  const membershipId = membership?.id ?? null;

  // CP-193: the med spa app has its own layout (components/medspa-app/frame).
  // Nothing below this line runs for med spas: no waiver gate, banners,
  // streak or spin plumbing.
  if (medspa) return <MedspaFrame business={business} membership={membership}>{children}</MedspaFrame>;

  // CP-137: the required-waiver gate, server-side — when it says no we render
  // the waiver INSTEAD of the app (no shell, no tabs, no route around it).
  // CP-211: fetched concurrently above; re-checked after a first enrollment.
  const [gate, [{ data: billing }, bannerOffer, { data: promoFactRows }]] = await Promise.all([
    enrolled ? fetchGate() : gateP!,
    restP!,
  ]);

  const gateWaiver = gate && gate.state !== "ok" && gate.waiver_id && gate.version_id
    ? { ...gate, waiver_id: gate.waiver_id, version_id: gate.version_id } : null;
  const gateActive = gateWaiver !== null;

  const promoFacts = ((Array.isArray(promoFactRows) ? promoFactRows[0] : promoFactRows) ?? null) as HousePromoFacts | null;
  const housePromos = buildHousePromos(promoFacts, membership, {
    bookingEnabled: bookingEnabled(business),
    membershipTabLabel: presetSpec(business.layout_preset).membershipTitle,
  });
  const billingRow = (Array.isArray(billing) ? billing[0] : billing) as { is_enabled?: boolean } | null;
  const vipEnabled = !!billingRow?.is_enabled;

  // CP-52: faint tiled background pattern (Design picker) for a warmer feel.
  // CP-54: customizable surface (page) + header colors. Default light when
  // unset. Content cards stay white; on-bg text auto-flips for contrast.
  const surfaceColor = business.surface_color ?? null;
  const headerColor = business.header_color ?? null;
  const bgStyle = patternStyle(
    business.background_pattern,
    // CP-57: pattern tint is customizable; defaults to the brand primary.
    business.pattern_color ?? business.brand_colors.primary,
    business.logo_url,
    business.brand_colors.secondary,
    business.brand_colors.accent,
    surfaceColor,
  );
  const surfaceFg = readableTextColor(surfaceColor);
  // CP-103.2: solid fill for the status-bar / notch strip.
  // CP-103.3 (Andrew): use the HEADER color, not the page background. The page
  // base is often a dark/tinted surface (or a pattern base), which read as a
  // random band above the offer banner. The header color is the app's own top
  // chrome, so the strip continues it and the whole top of the screen reads as
  // one deliberate piece. Default matches CustomerHeader's own `#fcfcfd`
  // fallback exactly, so an unconfigured business is seamless.
  const notchFill = headerColor ?? "#fcfcfd";

  // CP-168: the logo is on every screen — ask the browser for it before the
  // client bundle even boots (same trick the big chain apps use for their
  // above-the-fold assets). Same URL the header renders, so it's a cache hit.
  if (business.logo_url) preload(optimizedUrl(business.logo_url, 160), { as: "image" });

  return (
    // CP-58: `atlas-surface` scopes the card-style utility remaps (globals.css)
    // and designVars() supplies the card/button tokens for this business.
    <div
      // CP-103.1 (QA M-04): the real fix is the NATIVE portrait lock
      // (AndroidManifest screenOrientation + Info.plist), so the app simply
      // never rotates. The column stays phone-width — an earlier
      // `landscape:max-w-2xl` also matched DESKTOP browsers (they are
      // landscape too) and blew the app out to 672px there.
      className="atlas-surface max-w-md mx-auto min-h-screen relative"
      // CP-92: start content below the iPhone status bar (safe-area inset)
      // while the background color/pattern still paints behind it — the
      // notch area blends with the app instead of eating the top banner.
      // env() is 0 in regular browsers/PWA, so nothing changes there.
      style={{ ...bgStyle, ...designVars(business.card_style, business.button_style, business.cta_glow, business.brand_colors.primary), paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      {/* CP-135: sends a customer who came through a promo QR (or who still
          owes a required waiver) to /app/waiver. Renders nothing. */}
      <CampaignResumer businessSlug={business.slug} businessId={business.id} membershipId={membershipId} />
      <CelebrateWatcher
        businessName={business.name}
        primary={business.brand_colors.primary}
        membershipId={membershipId}
        businessId={business.id}
      />
      {/* CP-169: the "Get the app" card and the gift reveal stay out of the
          waiver gate — a new member's first screen is the waiver, and 5 s in
          the install card slid up over its sign button. */}
      {!gateActive && <PWAInstall primary={business.brand_colors.primary} businessName={business.name} />}
      <FeaturedOfferBanner
        primary={business.brand_colors.primary}
        offer={bannerOffer}
        offersEnabled={!!business.widget_config.offers}
        businessId={business.id}
        /* CP-56: customizable banner style (themes, gradients, etc.). */
        bannerStyleId={business.banner_style}
        secondary={business.brand_colors.secondary}
        accent={business.brand_colors.accent}
        /* CP-85.1: a featured OPEN raffle takes over this banner; tapping it
           jumps to the Rewards tab where the entry flow lives. */
        slug={params.business}
        promos={housePromos}
      />
      {/* CP-86: manager-posted announcement ("closing early Tuesday") —
          renders on every tab, realtime, dismissible per device. */}
      <AnnouncementBanner
        businessId={business.id}
        primary={business.brand_colors.primary}
        secondary={business.brand_colors.secondary}
      />
      {/* CP-29.1: auto-popping offer reveal — only renders if the customer
          hasn't already seen this offer on this device. */}
      {!!business.widget_config.offers && !gateActive && (
        <OfferRevealWatcher
          businessId={business.id}
          businessName={business.name}
          primary={business.brand_colors.primary}
          secondary={business.brand_colors.secondary}
          /* CP-45: per-member welcome-gift reveal (server-tracked). */
          membershipId={membershipId}
        />
      )}
      {gateWaiver ? (
        <WaiverSignClient
          business={business}
          membershipId={membershipId}
          defaultName={user.user_metadata?.full_name ?? ""}
          campaign={null}
          waiver={{
            waiver_id: gateWaiver.waiver_id,
            waiver_title: gateWaiver.waiver_title ?? "Waiver",
            version_id: gateWaiver.version_id,
            version_no: gateWaiver.version_no ?? 1,
            body_text: gateWaiver.body_text ?? "",
            document_url: gateWaiver.document_url,
          }}
          alreadySignedCurrent={false}
          gateMode
          minorsEnabled={gateWaiver.minors_enabled ?? true}
          awaitingGuardianEmail={gateWaiver.state === "awaiting_guardian" ? gateWaiver.guardian_email : null}
        />
      ) : (
      <CustomerAppShell
        primary={business.brand_colors.primary}
        widgetConfig={business.widget_config}
        /* CP-131: niche layout preset → tab set. */
        layoutPreset={business.layout_preset ?? null}
        /* CP-32: wired so the bottom-nav Rewards tab can show the
           red/orange "!" Google-review nudge badge. */
        businessId={business.id}
        membershipId={membershipId}
        /* CP-52.2: the pattern lives on the shell wrapper (which otherwise
           painted bg-zinc-50 over it). */
        backgroundStyle={bgStyle}
        /* CP-54: surface text color (auto-contrast) + chrome (header/nav) color. */
        surfaceFg={surfaceFg}
        chromeColor={headerColor}
        /* CP-103 (QA S-03): no Google review link → no review nudge badge. */
        reviewUrl={business.google_review_url}
        /* CP-52.4: shared header (logo + quick actions) on every tab. */
        header={
          <CustomerHeader
            business={business}
            membershipId={membershipId}
            membership={membership}
            vipEnabled={vipEnabled}
            headerColor={headerColor}
          />
        }
      >
        {children}
      </CustomerAppShell>
      )}

      {/* ═══════════ CP-103.2: STATUS-BAR STRIP ═══════════
          BUG: FeaturedOfferBanner is `sticky` with `top: env(safe-area-inset-top)`
          (CP-92, so it pins just under the clock rather than beneath it). That
          leaves the band from y=0 to the inset with NOTHING pinned in it. The
          wrapper's paddingTop paints that band only while the page is at rest —
          it scrolls away with everything else, so as soon as you scroll past the
          inset, page content slides up behind the clock/battery and appears to
          "leak" above the banner. The same leak happens on tabs with no featured
          offer at all, since nothing is pinned there either.

          FIX: one fixed, non-interactive strip that always occupies exactly that
          band and paints the page's own base color. Height is env(...) so it
          collapses to 0px on Android, on notchless phones and in desktop
          browsers — no device-specific numbers anywhere. z-40 matches the banner
          (which starts BELOW this strip, so they never overlap) and stays under
          the z-50 popups/toasts, which keep their own top spacing.
          Fill = the business's header color (see notchFill above). */}
      <div
        aria-hidden
        className="fixed top-0 left-0 right-0 max-w-md mx-auto z-40 pointer-events-none"
        style={{ height: "env(safe-area-inset-top, 0px)", background: notchFill }}
      />
    </div>
  );
}
