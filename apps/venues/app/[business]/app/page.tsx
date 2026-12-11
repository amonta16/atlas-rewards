import { Fragment } from "react";
import { optimizedUrl } from "@/lib/img";
import { Gift, ChevronRight } from "lucide-react";
import { notFound } from "next/navigation";
import { createClient, getCachedUser } from "@/lib/supabase/server";
import { sendToLogin } from "@/lib/app-auth";
import { getBusinessBySlug, getFeaturedOffer, getMyMembership, type FeaturedOfferRow } from "@/lib/data/customer-app";
import { offerCardMeta, offerCardStyle } from "@/lib/offer-card-styles";
import { SectionDivider, SectionHeading } from "@/components/customer/section-elements";
import { NewsSection } from "@/components/customer/news-section";
import { TopRewardsGrid } from "@/components/customer/top-rewards-grid";
// CP-122: base-aware client link for server components — kills the raw
// path-form <a> reload/glitch on "See all" + "View more rewards".
import { AppLink } from "@/components/customer/app-link";
import { LiveMemberCard } from "@/components/customer/live-member-card";
// CP-220: points-expiry line under the card (entertainment apps).
import { PointsExpiryNote, type PointsExpiry } from "@/components/customer/points-expiry-note";
import { WinbackBanner } from "@/components/customer/winback-banner";
// CP-87: referred friends see their "spend $X to unlock your bonus" progress.
import { ReferralProgressCard } from "@/components/customer/referral-progress-card";
import { MembershipHub } from "@/components/customer/membership-hub";
import { LocationCard } from "@/components/customer/location-card";
import { NotificationBell } from "@/components/notifications/notification-bell";
// CP-85.1: raffle edition of the Featured card — renders itself only when a
// featured raffle is scheduled/open, ABOVE the featured offer card.
import { FeaturedRaffleCard } from "@/components/customer/featured-raffle-card";
// CP-42: reuse the existing Daily Spin button (the same one Andrew has
// on Rewards) under the Featured offer on Home.
import { DailySpinButton } from "@/components/customer/daily-spin-button";
// CP-43.3: mini streak teaser — shows progress to the first streak reward.
import { StreakMini } from "@/components/customer/streak-mini";
// CP-132: dated events + weekly specials.
import { EventsSection, type EventRow } from "@/components/customer/events-section";
import { SpecialsStrip, type SpecialRow } from "@/components/customer/specials-strip";
// CP-43.3: PwaWelcomeOverlay (the installed "welcome + enable notifications"
// modal) was removed — it competed with the bell nudge for the notification
// ask. The bell nudge (EnablePushNudge in the app shell) is now the single
// notification-activation moment, and the welcome gift reveal follows it.
import type { Business, Membership } from "@/lib/types/database";
// CP-131: per-niche layout preset → order of the Home modules.
import { presetSpec, type HomeModule } from "@/lib/layout-presets";
// CP-147: "Book a cage / bay / lane" card → /book (entertainment presets).
import { BookCard } from "@/components/customer/book-card";
// CP-152: full-width Daily Spin card (entertainment preset).
import { WheelPreviewCard } from "@/components/customer/wheel-preview-card";
import { bookingEnabled, type BookingResource } from "@/lib/booking";
// CP-193: med spas get their own Home (components/medspa-app).
import { isMedspaApp } from "@/lib/medspa-app/route";
import { MedspaHome } from "@/components/medspa-app/home-screen";
import { timed } from "@/lib/perf/launch";
import { HomeReady } from "@/components/perf/home-ready";
import { HomeSnapshotWriter } from "@/components/customer/home-snapshot";

export const dynamic = "force-dynamic";

type TopReward = {
  id: string; name: string; point_cost: number; image_url: string | null;
  // CP-99: additional gallery photos returned by top_rewards_public.
  images?: string[] | null;
};

type NewsRow = {
  id: string; title: string; body: string | null;
  image_url: string | null; published_at: string;
};

export default async function CustomerHome({ params }: { params: { business: string } }) {
  // CP-89: business / user / membership / featured offer are all request-
  // memoized (lib/data/customer-app.ts + getCachedUser) — the layout already
  // fetched them in this same request, so these four "calls" are free here.
  // Only top_rewards and latest_news are page-specific network calls.
  // CP-211: session ‖ business (both shared with the layout via React cache —
  // whichever of the two asks first pays, the other gets the same promise).
  const [business, sessionUser] = await Promise.all([
    timed("page:business", getBusinessBySlug(params.business)),
    getCachedUser(),
  ]);
  if (!business) notFound();
  if (isMedspaApp(business)) return <MedspaHome business={business} membership={await getMyMembership(business.id)} />;
  if (!sessionUser) sendToLogin(params.business);

  const supabase = createClient();
  // CP-211: the first name (profiles) joins the batch — it only needs the
  // user id, which we already have. It used to be its own round trip after.
  const [user, mem, offer, { data: rewards }, { data: news }, { data: eventRows }, { data: specialRows }, { data: resourceRows }, { data: profile }, { data: expiryRows }] = await timed("page:home-batch", Promise.all([
    Promise.resolve(sessionUser),
    getMyMembership(business.id),
    getFeaturedOffer(business.id),
    // CP-52: show at least 4 top rewards on Home (was 2).
    supabase.rpc("top_rewards_public", { p_business_id: business.id, p_limit: 4 }),
    supabase.rpc("latest_news",        { p_business_id: business.id, p_limit: 3 }),
    // CP-132: upcoming events + weekly specials (both RPCs return [] on a
    // pre-CP-132 DB → the sections simply don't render).
    supabase.rpc("list_business_events",   { p_business_id: business.id, p_limit: 6 }),
    supabase.rpc("list_business_specials", { p_business_id: business.id }),
    // CP-147: bookable resources (only fetched when booking is switched on;
    // returns [] on a pre-CP-147 DB so the card simply doesn't render).
    bookingEnabled(business)
      ? supabase.rpc("list_booking_resources", { p_business_id: business.id })
      : Promise.resolve({ data: [] as BookingResource[] }),
    sessionUser
      ? supabase.from("profiles").select("full_name").eq("id", sessionUser.id).maybeSingle()
      : Promise.resolve({ data: null as { full_name: string | null } | null }),
    // CP-220: when this member's points expire (empty where they never do).
    business.points_expiry_days
      ? supabase.rpc("my_points_expiry", { p_business_id: business.id })
      : Promise.resolve({ data: null }),
  ]));
  const pointsExpiry = ((Array.isArray(expiryRows) ? expiryRows[0] : expiryRows) ?? null) as PointsExpiry | null;

  const topRewards = (rewards ?? []) as TopReward[];
  const newsPosts = (news ?? []) as NewsRow[];
  const upcomingEvents = (eventRows ?? []) as EventRow[];
  const weeklySpecials = (specialRows ?? []) as SpecialRow[];
  const bookable = ((resourceRows ?? []) as BookingResource[]).filter(r => r.is_active);

  const firstName = (profile?.full_name ?? user.email?.split("@")[0] ?? "there").split(" ")[0];

  const greeting = business.welcome_message || `Welcome back, ${firstName}!`;
  const points = mem?.points_balance ?? 0;
  // CP-73: Bronze/Silver/Gold tiers removed from the customer app.

  // Days-left for the in-page Featured Offer card lower down.
  // Note: the sticky offer banner that used to live here was lifted to the
  // customer layout in CP-21 (components/customer/featured-offer-banner.tsx)
  // so it persists across every tab — not just Home. The Featured Offer
  // *card* below still renders here so the Home page keeps its hero spot.
  const offerDaysLeft = offer?.expires_at
    ? Math.max(0, Math.ceil((new Date(offer.expires_at).getTime() - Date.now()) / 86_400_000))
    : null;

  // CP-131: the preset decides which modules appear on Home and in what
  // order. "custom" reproduces the pre-CP-131 page exactly. Every block
  // keeps its own visibility rules (widget flags, "hides itself when empty").
  const layout = presetSpec(business.layout_preset);
  const homeOrder = layout.home;

  const blocks: Record<HomeModule, React.ReactNode> = {
    member_card: business.widget_config.points_card ? (
      // CP-136.3: plain spacing. Overlapping the hero is decided by the
      // wrapper around the module list, not by this block — see below.
      <div className="px-4 mt-5">
        <LiveMemberCard
          business={business}
          membershipId={mem?.id ?? null}
          initialPoints={points}
          isMember={!!mem}
        />
        <PointsExpiryNote expiry={pointsExpiry} timezone={business.contact_info?.timezone ?? null} />
      </div>
    ) : null,

    // Win-back banner — surfaces personal messages from the Come-Back AI
    winback: <WinbackBanner business={business} membershipId={mem?.id ?? null} />,

    // CP-87: pending-referral progress (referee side) — hides itself
    // unless this member was referred and hasn't hit the spend goal.
    referral: (
      <ReferralProgressCard
        businessId={business.id}
        membershipId={mem?.id ?? null}
        primary={business.brand_colors.primary}
        secondary={business.brand_colors.secondary}
      />
    ),

    // CP-85.1: featured RAFFLE card (client component; hides itself when no
    // featured raffle is scheduled or open).
    raffle: business.widget_config.offers ? (
      <FeaturedRaffleCard business={business} slug={params.business} />
    ) : null,

    // Featured offer — only when one exists in DB. CP-26: poppy glow border
    // per Andrew's mock — a thick cyan/brand ring with a soft outer glow
    // so the featured card grabs attention on the home feed.
    featured_offer: business.widget_config.offers && offer ? (
      <>
        <div className="px-4 mt-5">
          <div
            className="relative rounded-3xl p-[3px]"
            style={{
              // CP-53: ring now uses the business's own brand colors
              // (was a fixed cyan that clashed with some brands).
              background: `linear-gradient(135deg, ${business.brand_colors.secondary} 0%, ${business.brand_colors.primary} 50%, ${business.brand_colors.accent} 100%)`,
              boxShadow: `0 0 0 4px ${business.brand_colors.primary}11, 0 12px 30px -8px ${business.brand_colors.primary}55`,
            }}
          >
            {/* Tiny ⭐ FEATURED ribbon top-left */}
            <span
              className="absolute -top-2.5 left-3 z-10 inline-flex items-center gap-1 text-[9px] font-black tracking-widest uppercase px-2 py-1 rounded-full text-white shadow"
              style={{ background: `linear-gradient(135deg, ${business.brand_colors.primary}, ${business.brand_colors.secondary})` }}
            >
              <Gift className="h-2.5 w-2.5" /> Featured
            </span>
            {/* CP-66.1: the featured card's inner surface now wears the same
                offer-card style as the Limited-offers cards (was fixed white).
                The glow ring stays — that's the "featured" signal. */}
            {(() => {
              const cardCss = offerCardStyle(business.offer_card_style, business.brand_colors.primary, business.brand_colors.secondary);
              const dark = offerCardMeta(business.offer_card_style).dark;
              return (
            <div className="rounded-[20px] overflow-hidden" style={cardCss}>
              {offer.image_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={optimizedUrl(offer.image_url, 800)} alt={offer.title} className="h-40 w-full object-cover" />
              ) : (
                <div className="h-40 flex items-center justify-center"
                  style={{ background: `linear-gradient(135deg, ${business.brand_colors.accent} 0%, ${business.brand_colors.secondary} 100%)` }}>
                  <Gift className="h-12 w-12 text-white/80" />
                </div>
              )}
              <div className="p-4">
                {/* CP-46: punchier featured-offer headline — bigger, blacker
                    weight, tighter tracking + leading so a short promo like
                    "10% OFF MATCHA!" reads like a real billboard line. */}
                <div className={`text-xl font-black leading-[1.05] tracking-[-0.02em] ${dark ? "text-white" : "text-zinc-900"}`}>{offer.title}</div>
                {offer.description && <div className={`text-[13px] mt-1.5 leading-snug ${dark ? "text-white/65" : "text-zinc-500"}`}>{offer.description}</div>}
                {offerDaysLeft !== null && (
                  <div className="mt-2 flex items-center gap-1.5 text-[11px]">
                    <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${dark ? "bg-red-300" : "bg-red-500"}`} />
                    <span className={`font-extrabold ${dark ? "text-red-300" : "text-red-600"}`}>Expires in {offerDaysLeft} day{offerDaysLeft === 1 ? "" : "s"}</span>
                  </div>
                )}
              </div>
            </div>
              );
            })()}
          </div>
        </div>
        {/* CP-67: optional divider under the featured offer */}
        <SectionDivider business={business} />
      </>
    ) : null,

    // Top rewards — CP-131: the preset names it ("Redeem now" / "Ready to claim").
    top_rewards: business.widget_config.rewards_store && topRewards.length > 0 ? (
      <div className="px-4 mt-5">
        <div className="flex items-center justify-between mb-2.5">
          <SectionHeading business={business} className="text-sm">{layout.topRewardsHeading}</SectionHeading>
          {/* CP-47: make "See all" pop — a filled brand pill with a soft
              glow so customers notice there's a full rewards catalog. */}
          <AppLink
            slug={params.business}
            to="/rewards"
            className="inline-flex items-center gap-1 text-xs font-extrabold text-white rounded-full pl-3 pr-2 py-1.5 shadow-md active:scale-95 transition"
            style={{
              background: `linear-gradient(135deg, ${business.brand_colors.primary}, ${business.brand_colors.secondary})`,
              boxShadow: `0 6px 16px -4px ${business.brand_colors.primary}88`,
            }}
          >
            See all <ChevronRight className="h-3.5 w-3.5" />
          </AppLink>
        </div>
        {/* CP-53: locked rewards now open a detail popup right here on Home
            (client component); unlocked still deep-link to the redeem flow. */}
        <TopRewardsGrid
          businessSlug={params.business}
          rewards={topRewards}
          points={points}
          primary={business.brand_colors.primary}
          secondary={business.brand_colors.secondary}
          cardStyle={business.reward_card_style ?? null}
          layout={business.home_rewards_layout ?? null}
          businessFinePrint={business.reward_fine_print ?? null}
        />

        {/* CP-52.1: jump STRAIGHT to the full rewards catalog (no double-step
            through the rewards tab). */}
        <AppLink
          slug={params.business}
          to="/shop"
          className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-2xl py-3 text-sm font-extrabold text-white shadow-lg active:scale-[0.99] transition"
          style={{
            background: `linear-gradient(135deg, ${business.brand_colors.primary}, ${business.brand_colors.secondary})`,
            boxShadow: `0 10px 22px -8px ${business.brand_colors.primary}aa`,
          }}
        >
          View more rewards <ChevronRight className="h-4 w-4" />
        </AppLink>
      </div>
    ) : null,

    // CP-52: Daily Spin + Streak side by side. CP-131: presets that turn
    // streaks off (medspa, entertainment) simply leave this out of `home`.
    spin_streak: mem?.id ? (
      <div className="px-4 mt-4 grid grid-cols-2 gap-3 items-stretch">
        <DailySpinButton business={business} membershipId={mem.id} compact />
        <StreakMini business={business} membershipId={mem.id} compact />
      </div>
    ) : null,

    // CP-175: streak card on its own, full width. The Daily Spin now lives in the
    // `spin` wheel card for every preset, so the old side-by-side row is retired.
    streak: mem?.id ? (
      <div className="px-4 mt-4">
        <StreakMini business={business} membershipId={mem.id} />
      </div>
    ) : null,

    // Membership — single-tier exclusive card with billing CTA (hides itself
    // when the business hasn't enabled memberships).
    membership: (
      <MembershipHub
        business={business}
        membership={mem}
        userId={user.id}
      />
    ),

    // CP-132: weekly specials strip ("This week") — hides itself when empty.
    specials: <SpecialsStrip business={business} specials={weeklySpecials} />,

    // CP-132: next few dated events ("Coming up") — hides itself when empty.
    events: <EventsSection business={business} events={upcomingEvents} limit={3} />,

    // CP-152: the Daily Spin as a full card with a live mini wheel.
    spin: mem?.id ? <WheelPreviewCard business={business} membershipId={mem.id} /> : null,

    // CP-147: booking card — only when booking is on and resources exist.
    booking: bookingEnabled(business) ? <BookCard business={business} slug={params.business} resources={bookable} /> : null,

    // News & updates — CP-69: billboard cards + tappable detail sheet.
    news: newsPosts.length > 0 ? <NewsSection business={business} posts={newsPosts} /> : null,

    // CP-52.6: location map + Call-now card.
    location: business.widget_config.location ? <LocationCard business={business} /> : null,
  };

  return (
    <div className="relative">
      {/* CP-89: OffersRevalidator mount removed — CP-88 neutralised it (the
          router.refresh() stampede); the featured-offer banner + limited
          offers keep their own targeted realtime listeners. */}

      {/* CP-52.4: header (logo + quick actions) now lives in the app shell so
          it appears on every tab — not just here. */}

      {/* Hero */}
      <div className="relative h-56 overflow-hidden">
        {business.hero_image_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={optimizedUrl(business.hero_image_url, 800)} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(135deg, ${business.brand_colors.primary} 0%, ${business.brand_colors.secondary} 100%)` }}
          />
        )}
        <div className="absolute inset-0 bg-black/20" />
        <div className="absolute top-0 left-0 right-0 p-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-white/85 text-[10px] font-semibold tracking-widest uppercase">{business.name}</div>
            <h2 className="text-white text-xl font-bold leading-tight mt-1">{greeting}</h2>
          </div>
          {/* CP-32: notification bell — only when the customer is a member. */}
          {mem?.id && (
            <NotificationBell
              primary={business.brand_colors.primary}
              membershipId={mem.id}
              businessId={business.id}
            />
          )}
        </div>
      </div>

      {/* CP-131: modules in the preset's order (see blocks above).
          CP-136.3: whichever module renders FIRST tucks up into the hero.
          This used to key off homeOrder[0] === "member_card", which is the
          preset's order — not what the customer actually sees. Flippos runs
          the entertainment preset, whose first module is the membership /
          pass card, and Flippos has memberships switched off: that block
          rendered nothing, so the points card sat below the hero with a gap
          while every "custom" preset business tucked it in. React emits no
          DOM node for a block that renders null, so `*:first-child` is
          always the first module on screen, whatever the preset and
          whatever the business has configured. */}
      <div className="[&>*:first-child]:-mt-7 [&>*:first-child]:relative [&>*:first-child]:z-10">
        {homeOrder.map((key) => (
          <Fragment key={key}>{blocks[key]}</Fragment>
        ))}
      </div>
      <HomeSnapshotWriter slug={params.business} business={business.name} firstName={firstName} points={points}
        pointsLabel="Your points" primary={business.brand_colors.primary} secondary={business.brand_colors.secondary} />
      <HomeReady />
    </div>
  );
}
