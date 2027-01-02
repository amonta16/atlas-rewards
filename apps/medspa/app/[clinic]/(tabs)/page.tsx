import Link from "next/link";

/** Audit step 4: a preview app opened from the Home Screen tells the venue site (skip-ahead gate). */
const VENUE_SITE = (process.env.VENUE_APP_ORIGIN || "https://www.atlas-engine.app").replace(/\/$/, "");
import { HomeGift } from "@/components/scratch-gift";
import { OccasionBanner } from "@/components/occasion-banner";
import { TreatmentGifts } from "@/components/treatment-gifts";
import { getScratchGift } from "@/lib/gifts";
import { treatmentGifts } from "@/lib/preview";
import "@fontsource/caveat/600.css";
import { optimizedUrl } from "@atlas/core/img";
import { activeTreatments, DEMO_SLUG, getClinic, skinScanOn } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";
import { getRewardStates } from "@/lib/reward-windows";
import { bookingOptions, cherryLink, FINANCING_LIMITS, type FinancingMethod } from "@/lib/medspa";
import { fromPrice, priceLabel } from "@/lib/plans";
import { mainArea } from "@/lib/treatment-areas";
import { TopBar, Wordmark } from "@/components/chrome";
import { ActionButton } from "@/components/action-sheet";
import { RecentlyViewed, type CatalogItem } from "@/components/recently-viewed";
import { InstallCard } from "@/components/install-app";
import { IcCalendar, IcLock, IcNext, IcPin } from "@/components/icons";
import { ScanCard } from "@/components/skin-scan/scan-card";
import { GlideLink } from "@/components/glide";
import { CherryButton, CherryMark } from "@/components/cherry";
import { KlarnaMark } from "@/components/pay-marks";

export default async function Home({ params }: { params: { clinic: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const patient = await getPatient(clinic);
  const gift = patient.signedIn || (clinic.isExample && clinic.id === "example") ? await getScratchGift(clinic, patient.membershipId) : null;
  const rewardStates = await getRewardStates(clinic, patient);
  const base = `/${clinic.slug}`;
  const treatments = activeTreatments(clinic);
  const shopItems = clinic.cfg.shop.enabled ? clinic.cfg.shop.items.filter((s) => s.is_active) : [];
  const gallery = clinic.cfg.gallery.filter((g) => g.consent && g.before_url && g.after_url).slice(0, 6);
  const book = bookingOptions(clinic.cfg.booking, clinic.name, clinic.phone, null);
  const team = clinic.cfg.providers.filter((p) => p.is_active);
  const payLater = clinic.cfg.shop.enabled ? (["klarna", "affirm"] as FinancingMethod[]).filter((m) => clinic.cfg.shop.financing[m]) : [];
  const cherry = cherryLink(clinic.cfg);
  const about = clinic.about || team[0]?.bio || null;
  const scanOn = skinScanOn(clinic);
  const guides = treatments.filter((t) => t.image_url && !/consult/i.test(t.name)).slice(0, 8);

  const catalog: CatalogItem[] = [
    ...treatments.map((t) => ({ key: `t:${t.id}`, name: t.name, price: fromPrice(t), image: t.image_url, art: mainArea(t), href: `${base}/shop/treatment/${t.id}` })),
    ...shopItems.filter((i) => i.kind !== "gift_card").map((i) => ({ key: `i:${i.id}`, name: i.name, price: priceLabel(i.price_cents), image: i.image_url, href: `${base}/shop/item/${i.id}` })),
  ];

  return (
    <>
      <TopBar slug={clinic.slug} banner={gift?.choices && !clinic.tour ? <OccasionBanner choices={gift.choices} expiresIn={gift.expiresIn ?? null} /> : undefined} wordmark={<Wordmark name={clinic.name} logoUrl={clinic.logoUrl} size={(clinic.preview || clinic.tour) && clinic.logoUrl ? "md" : "sm"} />} />

      {/* Hero + points */}
      <section className="relative">
        <div className="relative h-[292px] overflow-hidden bg-ink">
          {clinic.heroUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={optimizedUrl(clinic.heroUrl, 900)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/5 to-black/20" />
          <div className="absolute left-5 right-5 top-5 animate-rise">
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em] text-white">
              {patient.signedIn ? (patient.firstName ? `Welcome back, ${patient.firstName}!` : `Welcome back to ${clinic.name}!`) : `Welcome to ${clinic.name}`}
            </h1>
            <p className="mt-0.5 text-[16.5px] text-white/70">{clinic.name}</p>
          </div>
        </div>
        <Link
          href={patient.signedIn ? `${base}/rewards` : `${base}/login`}
          className="relative z-10 mx-5 -mt-7 flex h-[52px] items-center gap-3 rounded-[14px] bg-white pl-4 pr-3 shadow-[0_14px_30px_-16px_rgba(23,27,38,.4)]"
        >
          <span className="text-[18.5px] font-semibold tabular-nums">{patient.points.toLocaleString("en-US")}</span>
          <span className="min-w-0 flex-1 truncate text-[14px] text-sub">{clinic.name} points</span>
          <span className={`shrink-0 rounded-full px-2.5 py-[3px] text-[12.5px] font-semibold ${patient.isMember ? "bg-brand text-white" : "bg-[#E9EBED] text-ink"}`}>
            {patient.isMember ? (patient.planName ?? "Member") : "Not a member"}
          </span>
          <IcNext className="h-4 w-4 shrink-0 text-ink" strokeWidth={2.4} />
        </Link>
      </section>

      {/* CP-323: a pitch app shows treatments to swipe through instead of the $25 scratch gift */}
      {clinic.tour && <TreatmentGifts gifts={treatmentGifts(treatments)} primary={clinic.primary} fullName={patient.fullName ?? undefined} clinicName={clinic.name} />}
      {!clinic.tour && <HomeGift gift={gift} firstName={patient.firstName} slug={clinic.slug} primary={clinic.primary} pointsLabel="points" fullName={patient.fullName ?? undefined} clinicName={clinic.name} />}

      <InstallCard clinicName={clinic.name} slug={clinic.slug} reportTo={clinic.preview ? VENUE_SITE : undefined} store={!!clinic.showcase} />

      <RecentlyViewed slug={clinic.slug} catalog={catalog} />

      {/* Pay later: Cherry first (treatments), else the Shop's Klarna / Affirm */}
      {cherry && (
        <CherryButton url={cherry} clinic={clinic.name} className="mx-5 mt-7 flex w-[calc(100%-2.5rem)] items-center gap-3.5 rounded-[14px] bg-[#F4F5F6] p-4 text-left transition active:scale-[0.99]">
          <CherryMark />
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold leading-tight">Treat today. Pay over time.</span>
            <span className="mt-0.5 block text-[14px] leading-snug text-sub">Apply for a payment plan with Cherry.</span>
          </span>
          <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
        </CherryButton>
      )}
      {!cherry && payLater.length > 0 && (
        <Link href={`${base}/shop?tab=browse`} className="mx-5 mt-7 flex items-center gap-3.5 rounded-[14px] bg-[#F4F5F6] p-4">
          {payLater[0] === "klarna"
            ? <KlarnaMark className="h-[30px]" />
            : <span className="shrink-0 rounded-[8px] bg-white px-2.5 py-1.5 text-[14px] font-bold text-[#111]">{FINANCING_LIMITS[payLater[0]].label}</span>}
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold leading-tight">Treat today. Pay later. Earn rewards.</span>
            <span className="mt-0.5 block text-[14px] leading-snug text-sub">Choose {FINANCING_LIMITS[payLater[0]].label} at checkout.</span>
          </span>
        </Link>
      )}

      {/* Membership */}
      {clinic.plans.length > 0 && (
        <Link href={`${base}/shop?tab=memberships`} className="card-sheen mx-5 mt-4 block rounded-[14px] p-5 text-center text-white">
          <h3 className="text-[23px] font-semibold leading-snug tracking-[-0.01em]">
            {patient.isMember ? "Your membership perks" : `Save big as a ${clinic.name} member`}
          </h3>
          <p className="mt-1.5 text-[15px] text-white/75">
            {patient.isMember ? "Everything included, in one place." : "Treatments every month. Member pricing. Exclusive perks."}
          </p>
          <span className="mt-4 inline-flex h-12 items-center rounded-[12px] bg-white px-5 text-[15px] font-semibold text-ink">See benefits</span>
        </Link>
      )}

      {/* Rewards */}
      {clinic.rewards.length > 0 && (
        <Rail title="Rewards" href={`${base}/rewards`}>
          {clinic.rewards.slice(0, 8).map((r) => {
            const open = rewardStates[r.id].open;
            return (
              <GlideLink key={r.id} glideKey={`r:${r.id}`} href={`${base}/rewards#${r.id}`} className={`w-[150px] shrink-0 overflow-hidden rounded-[14px] text-center ${open ? "bg-white shadow-card ring-1 ring-line" : "bg-[var(--p-soft)]"}`}>
                <div data-glide="media" className="aspect-[5/4] bg-[var(--p-tint)]">
                  {r.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={optimizedUrl(r.image_url, 300)} alt="" className={`h-full w-full object-cover ${open ? "" : "opacity-80 saturate-[.55]"}`} loading="lazy" />
                  )}
                </div>
                <div className="px-2 py-2.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--p-tint)] px-2 py-[3px] text-[11.5px] font-bold uppercase tracking-[0.06em] text-[color:var(--p-ink)]">{!open && <IcLock className="h-3 w-3" strokeWidth={2} />}{r.point_cost.toLocaleString("en-US")} points</span>
                  <p data-glide="title" className="mx-auto mt-1.5 line-clamp-2 w-fit text-[14.5px] font-medium leading-snug">{r.name}</p>
                </div>
              </GlideLink>
            );
          })}
        </Rail>
      )}

      {/* Book */}
      <section className="mx-5 mt-7">
        <ActionButton
          label="Book your next visit"
          options={book}
          sheet={{ title: "Book your next visit", body: `Choose how you'd like to book with ${clinic.name}.` }}
          className="flex w-full items-center gap-3.5 rounded-[14px] bg-[#F4F5F6] p-4 text-left transition active:scale-[0.99]"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black text-white"><IcCalendar className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16.5px] font-semibold">Book your next visit</span>
            <span className="block text-[14.5px] text-sub">{[book.url && "Online", (book.sms || book.whatsapp) && "By text", book.phone && "By phone"].filter(Boolean).join(" · ") || `Ask ${clinic.name}`}</span>
          </span>
          <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
        </ActionButton>
      </section>

      {/* Results */}
      {gallery.length > 0 && (
        <Rail title="Real results" href={`${base}/shop?tab=treatments`}>
          {gallery.map((g) => (
            <figure key={g.id} className="w-[250px] shrink-0">
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] bg-line">
                {[["Before", g.before_url], ["After", g.after_url]].map(([label, url]) => (
                  <div key={label} className="relative aspect-[4/5] bg-tint">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={optimizedUrl(url, 260)} alt={`${label}: ${g.caption}`} className="h-full w-full object-cover" loading="lazy" />
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[11.5px] font-semibold uppercase tracking-wide text-white">{label}</span>
                  </div>
                ))}
              </div>
              <figcaption className="px-0.5 pt-2">
                <p className="truncate text-[15px] font-semibold">{g.title}</p>
                <p className="truncate text-[14px] text-sub">{g.caption}</p>
              </figcaption>
            </figure>
          ))}
        </Rail>
      )}

      {/* Educate yourself: the skin scan + how each treatment works */}
      {(scanOn || guides.length > 0) && (
        <section className="mt-8">
          <div className="px-5">
            <h3 className="text-[22px] font-semibold tracking-[-0.015em]">Educate yourself</h3>
            <p className="mt-0.5 text-[14.5px] text-sub">Know what your skin needs, then how each treatment works.</p>
          </div>
          {scanOn && <div className="mx-5 mt-3"><ScanCard href={`${base}/skin-scan`} clinicName={clinic.name} scanOnly={clinic.slug === DEMO_SLUG} /></div>}
          {guides.length > 0 && (
            <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-5 pb-2">
              {guides.map((t) => (
                <GlideLink key={t.id} glideKey={`t:${t.id}`} href={`${base}/shop/treatment/${t.id}`} className="w-[164px] shrink-0 overflow-hidden rounded-[14px] bg-white shadow-card ring-1 ring-line">
                  <div data-glide="media" className="aspect-[4/3] bg-tint">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={optimizedUrl(t.image_url!, 330)} alt="" className="h-full w-full object-cover" loading="lazy" />
                  </div>
                  <div className="px-3 pb-3 pt-2.5">
                    <span className="pill-soft">{t.category}</span>
                    <p data-glide="title" className="mt-1.5 line-clamp-1 w-fit text-[15.5px] font-semibold">{t.name}</p>
                    <p className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug text-sub">{t.description}</p>
                    <span className="mt-1.5 inline-flex items-center gap-0.5 text-[14px] font-semibold text-brand">How it works <IcNext className="h-3 w-3" strokeWidth={2.4} /></span>
                  </div>
                </GlideLink>
              ))}
            </div>
          )}
        </section>
      )}

      {/* About */}
      {(about || clinic.googleReviewUrl) && (
        <section className="px-5 pt-8">
          {clinic.heroUrl && (
            <div className="aspect-[16/9] overflow-hidden rounded-[12px] bg-page">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizedUrl(clinic.heroUrl, 800)} alt="" className="h-full w-full object-cover" loading="lazy" />
            </div>
          )}
          {about && <>
            <h3 className="mt-4 text-[16.5px] font-semibold">About us</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-sub">{about}</p>
          </>}
          {clinic.googleReviewUrl && (
            <a href={clinic.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="mt-4 flex items-center justify-between border-t border-line pt-4">
              <span><span className="block text-[16.5px] font-semibold">Read all our reviews</span><span className="block text-[14.5px] text-sub">See what patients say on Google</span></span>
              <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
            </a>
          )}
        </section>
      )}

      {/* Find us */}
      {(clinic.address || clinic.phone) && (
        <section className="px-5 pb-4 pt-7">
          {clinic.address && (
            <div className="relative h-[190px] overflow-hidden rounded-t-[12px] bg-[#23262b]">
              <iframe title={`Map of ${clinic.name}`} loading="lazy" referrerPolicy="no-referrer"
                src={`https://maps.google.com/maps?q=${encodeURIComponent(clinic.address)}&z=14&output=embed`}
                className="pointer-events-none absolute inset-0 h-full w-full border-0 [filter:grayscale(1)_invert(.9)_contrast(.9)]" />
            </div>
          )}
          <div className={`bg-[#F4F5F6] px-5 py-3.5 ${clinic.address ? "rounded-b-[12px]" : "rounded-[12px]"}`}>
            <p className="text-[16.5px] font-semibold">{clinic.name}</p>
            {clinic.address && <p className="mt-1 flex items-start gap-1.5 text-[14.5px] text-sub"><IcPin className="mt-px h-4 w-4 shrink-0" />{clinic.address}</p>}
          </div>
          {clinic.phone && <a href={`tel:${clinic.phone}`} className="btn-ink mt-3">Call now</a>}
        </section>
      )}
    </>
  );
}

function Rail({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <div className="flex items-baseline justify-between px-5">
        <h3 className="text-[22px] font-semibold tracking-[-0.015em]">{title}</h3>
        <Link href={href} className="flex items-center gap-0.5 text-[14.5px] font-medium text-ink">See more <IcNext className="h-3.5 w-3.5" strokeWidth={2.2} /></Link>
      </div>
      <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-5 pb-2">{children}</div>
    </section>
  );
}
