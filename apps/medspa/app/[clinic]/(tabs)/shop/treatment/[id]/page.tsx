import { notFound } from "next/navigation";
import Link from "next/link";
import { optimizedUrl } from "@atlas/core/img";
import { getClinic, treatmentById } from "@/lib/clinic";
import { bookingOptions, cherryLink } from "@/lib/medspa";
import { fromPrice, priceLabel } from "@/lib/plans";
import { SubBar } from "@/components/chrome";
import { ActionButton } from "@/components/action-sheet";
import { CherryButton, CherryMark } from "@/components/cherry";
import { TrackView } from "@/components/recently-viewed";
import { SaveButton } from "@/components/save-button";
import { getSaved } from "@/lib/saves";
import { AreaArt } from "@/components/area-art";
import { area, areasOf } from "@/lib/treatment-areas";
import { IcCheck, IcClock, IcNext, IcSpark } from "@/components/icons";

export default async function TreatmentDetail({ params }: { params: { clinic: string; id: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const t = treatmentById(clinic, params.id);
  if (!t) notFound();
  const base = `/${clinic.slug}`;
  const saved = await getSaved(clinic);
  const areas = areasOf(t);
  const cherry = cherryLink(clinic.cfg);
  const plans = clinic.plans.filter((p) => p.included.some((i) => i.treatment_id === t.id));
  const results = clinic.cfg.gallery.filter((g) => g.consent && g.treatment_id === t.id && g.before_url && g.after_url).slice(0, 4);

  return (
    <article data-glide-hero={`t:${t.id}`}>
      <TrackView slug={clinic.slug} itemKey={`t:${t.id}`} />
      <SubBar slug={clinic.slug} title="Shop" fallback={`${base}/shop?tab=treatments`} />
      <div className="relative">
        <div data-glide="media" className="relative aspect-[4/3] overflow-hidden bg-tint">
          {t.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={optimizedUrl(t.image_url, 900)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </div>
        {saved && <SaveButton slug={clinic.slug} clinicId={clinic.id} itemKey={`t:${t.id}`} name={t.name} saved={saved.includes(`t:${t.id}`)} label className="absolute bottom-3 right-3" />}
      </div>

      <section className="px-5 pb-2 pt-5">
        <span className="pill-soft">Treatment</span>
        <h1 data-glide="title" className="mt-2.5 w-fit text-[27px] font-semibold leading-[1.15] tracking-[-0.02em]">{t.name}</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-sub">{t.description}</p>
        <p className="mt-4 flex items-center gap-3 text-[16.5px]">
          <span className="font-semibold">{fromPrice(t)}</span>
          {t.member_price_cents ? <><span className="h-4 w-px bg-line" /><span className="font-semibold text-brand">{priceLabel(t.member_price_cents)} for Members</span></> : null}
        </p>
        {t.duration_minutes > 0 && <p className="mt-5 flex items-center gap-2.5 text-[17px] font-medium"><IcClock className="h-5 w-5" />{t.duration_minutes} min per treatment</p>}
      </section>

      {areas.length > 0 && (
        <section className="mt-4 space-y-2.5 bg-page px-5 py-6">
          <h2 className="pb-1 text-[22px] font-semibold tracking-[-0.015em]">What it&apos;s for</h2>
          {areas.map(area).map((a) => (
            <Link key={a.id} href={`${base}/shop?tab=browse&area=${a.id}`} className="flex min-h-[92px] items-center gap-5 rounded-[14px] bg-white px-5 py-4">
              <AreaArt id={a.id} className="h-11 w-11 shrink-0 text-ink" />
              <span className="min-w-0"><span className="block text-[17px] font-medium">{a.label}</span><span className="mt-0.5 block text-[15.5px] leading-snug text-sub">{a.line}</span></span>
            </Link>
          ))}
        </section>
      )}

      {cherry && t.category !== "Consult" && (
        <CherryButton url={cherry} clinic={clinic.name} className="mx-5 mt-3 flex w-[calc(100%-2.5rem)] items-center gap-3 rounded-[14px] bg-[#F4F5F6] px-5 py-3.5 text-left transition active:scale-[0.99]">
          <CherryMark />
          <span className="min-w-0 flex-1 text-[15.5px] font-semibold leading-tight">Pay for this over time</span>
          <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
        </CherryButton>
      )}

      {plans.length > 0 && (
        <section className="mx-5 mt-5 rounded-[14px] bg-[#F4F5F6] p-4">
          <p className="eyebrow">Included in</p>
          {plans.map((p) => (
            <Link key={p.id} href={`${base}/shop/membership/${p.id}`} className="mt-2 flex items-center justify-between text-[16.5px] font-semibold">
              {p.name} · {priceLabel(p.price_cents)}/mo <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
            </Link>
          ))}
        </section>
      )}

      {results.length > 0 && (
        <section className="mt-7 px-5">
          <h2 className="text-[22px] font-semibold tracking-[-0.015em]">Results</h2>
          <div className="mt-3 space-y-4">
            {results.map((g) => (
              <figure key={g.id}>
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] bg-line">
                  {[["Before", g.before_url], ["After", g.after_url]].map(([label, url]) => (
                    <div key={label} className="relative aspect-square">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={optimizedUrl(url, 360)} alt={`${label}: ${g.caption}`} className="h-full w-full object-cover" loading="lazy" />
                      <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[12px] font-semibold uppercase text-white">{label}</span>
                    </div>
                  ))}
                </div>
                <figcaption className="px-1 pt-2 text-[15px] text-sub">{g.caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {t.aftercare.length > 0 && (
        <section className="mt-7 px-5">
          <h2 className="text-[22px] font-semibold tracking-[-0.015em]">What to expect?</h2>
          <div className="mt-3 rounded-[12px] border border-line p-4">
            <p className="flex items-center gap-2 text-[16px] font-semibold"><IcSpark className="h-[18px] w-[18px]" />After your treatment</p>
            <ul className="mt-2.5 space-y-2">
              {t.aftercare.map((a) => <li key={a} className="flex gap-2 text-[15px] leading-snug text-sub"><IcCheck className="mt-[1px] h-4 w-4 shrink-0 text-ink" />{a}</li>)}
            </ul>
          </div>
        </section>
      )}

      <section className="sticky z-20 bg-gradient-to-t from-white via-white to-white/0 px-5 pb-4 pt-6" style={{ bottom: "calc(var(--bar) + env(safe-area-inset-bottom, 0px))" }}>
        <ActionButton label="Book now" options={bookingOptions(clinic.cfg.booking, clinic.name, clinic.phone, t)}
          sheet={{ title: `Book ${t.name}`, body: `${t.duration_minutes > 0 ? `${t.duration_minutes} minutes · ` : ""}${fromPrice(t)}` }} />
      </section>
    </article>
  );
}
