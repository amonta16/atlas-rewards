"use client";
/**
 * CP-333 · The guest's phone with this offer's notification dropping in, then the gift on their
 * Home tab. Same idea as the med spa desk (CP-262), in the venue's own logo and colours.
 */
import { useEffect, useState } from "react";
import { offerPush, type PushOffer } from "@/lib/offer-push";

export function OfferPhonePreview({ offer, image, gift, business, icon, brand }: {
  offer: PushOffer & { template_id: string }; image: string; gift: string | null; business: string; icon: string | null; brand: string;
}) {
  const [beat, setBeat] = useState(0); // each beat drops the notification in again
  useEffect(() => {
    const t = window.setInterval(() => setBeat((b) => b + 1), 4800);
    return () => window.clearInterval(t);
  }, []);
  const ends = new Date(Date.now() + 7 * 86_400_000);
  const push = offerPush(offer, business, ends);
  return (
    <div className="relative mx-auto w-[262px]">
      <div key={`${offer.template_id}:${beat}`} aria-label="Notification preview"
        className="offer-push absolute inset-x-[-14px] top-[-2px] z-10 flex items-start gap-2.5 rounded-[18px] bg-[#EDEEF0]/95 px-3 py-2.5 shadow-[0_12px_30px_-12px_rgba(20,24,36,.45)] ring-1 ring-black/5 backdrop-blur">
        {icon
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={icon} alt="" className="mt-0.5 h-8 w-8 shrink-0 rounded-[8px] bg-white object-contain ring-1 ring-black/5" />
          : <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-[13px] font-bold text-white" style={{ background: brand }}>{business.slice(0, 1)}</span>}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2"><span className="line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-900">{push.title}</span><span className="shrink-0 text-[11px] text-zinc-500">now</span></span>
          <span className="line-clamp-2 text-[12px] leading-snug text-zinc-600">{push.body}</span>
        </span>
      </div>
      <div className="overflow-hidden rounded-t-[36px] border-[8px] border-b-0 border-[#1E2530] bg-white">
        <div className="relative flex h-[30px] items-center justify-between px-5 text-[11px] font-semibold text-zinc-900">
          <span>9:41</span>
          <span className="absolute left-1/2 top-0 h-[20px] w-[86px] -translate-x-1/2 rounded-b-[12px] bg-[#1E2530]" />
          <span className="h-[10px] w-[20px] rounded-[3px] border border-zinc-900 p-[1.5px]" aria-hidden><span className="block h-full w-[70%] rounded-[1px] bg-zinc-900" /></span>
        </div>
        <div className="px-3.5 pb-6 pt-14">
          <div className="flex items-baseline justify-between"><span className="text-[17px] font-semibold tracking-[-0.01em] text-zinc-900">A gift for you</span><span className="text-[11px] text-zinc-600">Ends {ends.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></div>
          <div className="relative mt-2.5 aspect-[5/3] overflow-hidden rounded-[14px] bg-zinc-100 shadow-[0_12px_24px_-16px_rgba(23,28,45,.6)] ring-1 ring-black/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={image} src={image} alt="" className="offer-art-in h-full w-full object-cover" />
          </div>
          <p className="mt-3 text-center text-[15px] font-semibold leading-tight tracking-[-0.01em] text-zinc-900">{offer.custom_title || offer.name}</p>
          {offer.custom_description && <p className="mt-1 line-clamp-2 text-center text-[12px] text-zinc-600">{offer.custom_description}</p>}
          {gift && <p className="mx-auto mt-3 w-fit rounded-full px-4 py-1.5 text-center text-[12.5px] font-semibold text-white" style={{ background: brand }}>{gift}</p>}
        </div>
      </div>
    </div>
  );
}
