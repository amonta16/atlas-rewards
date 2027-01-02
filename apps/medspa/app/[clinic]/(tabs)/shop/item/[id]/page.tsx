import { notFound } from "next/navigation";
import { optimizedUrl } from "@atlas/core/img";
import { getClinic } from "@/lib/clinic";
import { bookingOptions, cherryLink, SHOP_KIND_LABEL } from "@/lib/medspa";
import { priceLabel } from "@/lib/plans";
import { SubBar } from "@/components/chrome";
import { ActionButton } from "@/components/action-sheet";
import { BuyPanel } from "@/components/buy-panel";
import { CherryButton, CherryMark } from "@/components/cherry";
import { IcNext } from "@/components/icons";
import { TrackView } from "@/components/recently-viewed";
import { SaveButton } from "@/components/save-button";
import { getSaved } from "@/lib/saves";
import { getPatient } from "@/lib/patient";
import { shopTakesCards } from "@/lib/payments";

export default async function ShopItem({ params }: { params: { clinic: string; id: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const item = clinic.cfg.shop.items.find((i) => i.id === params.id && i.is_active);
  if (!item) notFound();
  const price = item.kind === "gift_card"
    ? item.amounts.map((a) => priceLabel(a)).join(" · ")
    : priceLabel(item.price_cents);
  const [patient, takesCards, saved] = await Promise.all([getPatient(clinic), shopTakesCards(clinic), getSaved(clinic)]);
  const cherry = item.kind === "package" ? cherryLink(clinic.cfg) : null;
  const forSale = item.kind === "gift_card" ? item.amounts.length > 0 : (item.price_cents ?? 0) > 0;
  const options = bookingOptions({ ...clinic.cfg.booking, message: `Hi {practice}! I'd like to buy ${item.name}.` }, clinic.name, clinic.phone, null);

  return (
    <article data-glide-hero={`i:${item.id}`}>
      <TrackView slug={clinic.slug} itemKey={`i:${item.id}`} />
      <SubBar slug={clinic.slug} title="Shop" fallback={`/${clinic.slug}/shop?tab=browse`} />
      <div className="relative">
        <div data-glide="media" className="relative aspect-[4/3] overflow-hidden bg-page">
          {item.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={optimizedUrl(item.image_url, 900)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </div>
        {saved && <SaveButton slug={clinic.slug} clinicId={clinic.id} itemKey={`i:${item.id}`} name={item.name} saved={saved.includes(`i:${item.id}`)} label className="absolute bottom-3 right-3" />}
      </div>
      <section className="px-5 pb-6 pt-5">
        <span className="pill-soft">{SHOP_KIND_LABEL[item.kind]}</span>
        <h1 data-glide="title" className="mt-2.5 w-fit text-[27px] font-semibold leading-[1.15] tracking-[-0.02em]">{item.name}</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-sub">{item.description}</p>
        <p className="mt-4 flex items-center gap-3 text-[16.5px]">
          <span className="font-semibold">{price || "Price at the clinic"}</span>
          {item.member_price_cents ? <><span className="h-4 w-px bg-line" /><span className="font-semibold text-brand">{priceLabel(item.member_price_cents)} for Members</span></> : null}
        </p>
        {item.sessions && <p className="mt-1 text-[15px] text-sub">{item.sessions} sessions</p>}
      </section>
      {cherry && (
        <CherryButton url={cherry} clinic={clinic.name} className="mx-5 mb-3 flex w-[calc(100%-2.5rem)] items-center gap-3 rounded-[14px] bg-[#F4F5F6] px-5 py-3.5 text-left transition active:scale-[0.99]">
          <CherryMark />
          <span className="min-w-0 flex-1 text-[15.5px] font-semibold leading-tight">Pay for this over time</span>
          <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
        </CherryButton>
      )}
      {forSale ? (
        <BuyPanel slug={clinic.slug} isMember={patient.isMember} takesCards={takesCards} financing={clinic.cfg.shop.financing}
          itemName={item.name} image={item.image_url} pickupNote={item.pickup_note}
          points={patient.points} earnRate={clinic.pointsPerDollar} rewards={clinic.rewards}
          item={{ id: item.id, kind: item.kind, amounts: item.amounts, price_cents: item.price_cents, member_price_cents: item.member_price_cents }} />
      ) : (
        <section className="sticky z-20 bg-gradient-to-t from-white via-white to-white/0 px-5 pb-4 pt-6" style={{ bottom: "calc(var(--bar) + env(safe-area-inset-bottom, 0px))" }}>
          <ActionButton label="Ask about this" options={options}
            sheet={{ title: item.name, body: `${clinic.name} will tell you the price and have it ready for you.` }} />
        </section>
      )}
    </article>
  );
}
