import { optimizedUrl } from "@atlas/core/img";
import { activeTreatments, getClinic, type Clinic } from "@/lib/clinic";
import { bookingOptions, cherryLink, SHOP_KIND_LABEL, type FinancingMethod, FINANCING_LIMITS } from "@/lib/medspa";
import { priceLabel, type MedspaPlan } from "@/lib/plans";
import { TopBar } from "@/components/chrome";
import { TreatmentList } from "@/components/treatment-list";
import { AreaBrowser } from "@/components/area-browser";
import { PayLaterBanner } from "@/components/pay-later-banner";
import { CherryButton } from "@/components/cherry";
import { ActionButton } from "@/components/action-sheet";
import { GlideLink, GlideTabLink } from "@/components/glide";
import { getSaved } from "@/lib/saves";

const TABS = [
  { id: "browse", label: "Browse" },
  { id: "memberships", label: "Memberships" },
  { id: "treatments", label: "Treatments" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default async function Shop({ params, searchParams }: { params: { clinic: string }; searchParams: { tab?: string; cat?: string; area?: string; focus?: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const tab: TabId = TABS.find((t) => t.id === searchParams.tab)?.id ?? "browse";
  const base = `/${clinic.slug}`;

  return (
    <>
      <TopBar slug={clinic.slug} title="Shop" />
      <nav data-glide-tabs className="glide-subtabs sticky z-20 grid grid-cols-3 border-b border-line bg-white" style={{ top: "calc(60px + env(safe-area-inset-top, 0px))" }}>
        {TABS.map((t) => (
          <GlideTabLink key={t.id} href={`${base}/shop?tab=${t.id}`} replace scroll={false} aria-current={tab === t.id ? "page" : undefined}
            className={`relative py-4 text-center text-[15.5px] ${tab === t.id ? "font-semibold text-ink" : "text-sub"}`}>
            {t.label}
            {tab === t.id && <span className="absolute inset-x-0 bottom-[-1px] h-[2.5px] bg-ink" />}
          </GlideTabLink>
        ))}
      </nav>

      {/* White cards on the soft page, all the way down behind the tab bar. */}
      <div className="bg-page" style={{ minHeight: "calc(100dvh - 7rem)", marginBottom: "calc(-1 * (var(--bar-room) + env(safe-area-inset-bottom, 0px)))", paddingBottom: "calc(var(--bar-room) + env(safe-area-inset-bottom, 0px))" }}>
      {tab === "memberships" && <Memberships clinicSlug={clinic.slug} plans={clinic.plans} />}
      {tab === "treatments" && (
        <TreatmentList slug={clinic.slug} clinicId={clinic.id} saved={await getSaved(clinic)} treatments={activeTreatments(clinic)} initialCategory={searchParams.cat ?? null} autoFocus={searchParams.focus === "1"} />
      )}
      {tab === "browse" && <Browse clinic={clinic} base={base} area={searchParams.area ?? null} />}
      </div>
    </>
  );
}

function Memberships({ clinicSlug, plans }: { clinicSlug: string; plans: MedspaPlan[] }) {
  if (!plans.length) return <Empty title="Memberships are coming soon" body="Ask the front desk about member pricing." />;
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-5 pt-4">
      {plans.map((p, i) => (
        <GlideLink key={p.id} glideKey={`m:${p.id}`} href={`/${clinicSlug}/shop/membership/${p.id}`} className="animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
          <div data-glide="media" className="relative aspect-square overflow-hidden rounded-[10px] bg-ink">
            {p.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={optimizedUrl(p.image_url, 360)} alt="" className="photo-bw h-full w-full object-cover opacity-90" loading="lazy" />
            )}
            <div className="absolute inset-0 grid place-items-center bg-black/30 p-3 text-center">
              <span className="text-[13.5px] font-bold uppercase tracking-[0.2em] text-white drop-shadow">{p.name}</span>
            </div>
          </div>
          <p className="mt-2 line-clamp-2 text-[15px] font-medium leading-tight">{p.name}{p.tagline ? ` · ${p.tagline}` : ""}</p>
          <p className="mt-1 text-[14.5px] text-sub"><span className="font-semibold text-ink">{priceLabel(p.price_cents)}</span>/month</p>
        </GlideLink>
      ))}
    </div>
  );
}

function Browse({ clinic, base, area }: { clinic: Clinic; base: string; area: string | null }) {
  const treatments = activeTreatments(clinic);
  const items = clinic.cfg.shop.enabled ? clinic.cfg.shop.items.filter((s) => s.is_active) : [];
  const kinds = (["package", "product", "gift_card"] as const).filter((k) => items.some((i) => i.kind === k));
  const payLater = clinic.cfg.shop.enabled ? (["klarna", "affirm"] as FinancingMethod[]).filter((m) => clinic.cfg.shop.financing[m]).map((m) => FINANCING_LIMITS[m].label) : [];

  const cherry = cherryLink(clinic.cfg);
  // CP-332: no payment plan to offer, so the top of the Shop helps patients choose instead.
  const consult = bookingOptions(clinic.cfg.booking, clinic.name, clinic.phone, { name: "a consultation", booking_url: undefined });
  const canBook = !!(consult.url || consult.phone || consult.sms || consult.whatsapp);

  return (
    <div className="pt-5">
      {cherry && (
        <section className="card-sheen mx-5 rounded-[18px] px-5 py-7 text-center text-white">
          <h3 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.01em]">Treat today.<br />Pay over time with Cherry.</h3>
          <CherryButton url={cherry} clinic={clinic.name} className="mt-4 h-12 rounded-[12px] bg-white px-5 text-[15px] font-semibold text-ink">How does it work?</CherryButton>
        </section>
      )}
      {!cherry && payLater.length > 0 && <PayLaterBanner lenders={payLater} clinic={clinic.name} />}
      {!cherry && payLater.length === 0 && canBook && treatments.length > 0 && (
        <section className="card-sheen mx-5 rounded-[18px] px-5 py-7 text-center text-white">
          <h3 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.01em]">Not sure where to start?</h3>
          <p className="mt-1.5 text-[14.5px] text-white/80">Talk it through with {clinic.name} first.</p>
          <ActionButton label="Book a consultation" options={consult} sheet={{ title: "Book a consultation", body: `Choose how you'd like to reach ${clinic.name}.` }}
            className="mt-4 h-12 rounded-[12px] bg-white px-5 text-[15px] font-semibold text-ink" />
        </section>
      )}

      <AreaBrowser base={base} treatments={treatments} initial={area} />

      {kinds.map((k) => (
        <section key={k} className="mt-8">
          <h3 className="px-5 text-[22px] font-semibold tracking-[-0.015em]">{SHOP_KIND_LABEL[k]}</h3>
          <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-5 pb-2">
            {items.filter((i) => i.kind === k).map((i) => (
              <GlideLink key={i.id} glideKey={`i:${i.id}`} href={`${base}/shop/item/${i.id}`} className="w-[calc(50%-6px)] shrink-0">
                <div data-glide="media" className="aspect-square overflow-hidden rounded-[10px] bg-white">
                  {i.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={optimizedUrl(i.image_url, 340)} alt="" className="h-full w-full object-cover" loading="lazy" />
                  )}
                </div>
                <p data-glide="title" className="mt-2 w-fit max-w-full truncate text-[15px] font-medium">{i.name}</p>
                <p className="mt-0.5 text-[15px] font-semibold">
                  {i.kind === "gift_card" ? `From ${priceLabel(Math.min(...(i.amounts.length ? i.amounts : [0])))}` : priceLabel(i.price_cents)}
                </p>
              </GlideLink>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="px-8 pt-20 text-center">
      <p className="text-[22px] font-semibold">{title}</p>
      <p className="mt-1.5 text-[16px] text-sub">{body}</p>
    </div>
  );
}
