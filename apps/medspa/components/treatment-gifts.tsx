"use client";
/**
 * TreatmentGifts — CP-323 · the gift box on a pitch app (slug "pv-tour-…", lib/preview.ts).
 *
 * The same kraft parcel as ScratchGift, but it unwraps by itself on a loop and holds several
 * gifts to swipe through, one per treatment on the spa's own menu, instead of one cash reward.
 * The first touch (or key press) stops the loop and leaves the box open. Reduced motion: it
 * starts open and nothing moves by itself. Demo only: nothing is saved.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { optimizedUrl } from "@atlas/core/img";
import type { TreatmentGift } from "@/lib/preview";
import { GiftCodeModal } from "./gift-code";
import { giftFrontSvg } from "./scratch-gift";
import "@fontsource/caveat/600.css";

const CLOSED_MS = 2400;
const STEP_MS = 1700;
const MAX_STEPS = 4; // slides shown per loop before it wraps up again

export function TreatmentGifts({ gifts, primary, fullName, clinicName }: { gifts: TreatmentGift[]; primary: string; fullName?: string; clinicName: string }) {
  const [open, setOpen] = useState(false);
  const [auto, setAuto] = useState(true);
  const [idx, setIdx] = useState(0);
  const [seen, setSeen] = useState(true);
  const [chosen, setChosen] = useState<number | null>(null);
  const [showCode, setShowCode] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const art = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(giftFrontSvg(primary))}`, [primary]);
  const tag = (fullName ?? "").trim() || "For you";

  const goTo = useCallback((i: number, smooth = true) => {
    const r = rail.current;
    const el = r?.children[i] as HTMLElement | undefined;
    if (r && el) r.scrollTo({ left: el.offsetLeft - (r.clientWidth - el.clientWidth) / 2, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setAuto(false); setOpen(true); }
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // closed → open → slide, slide, slide → closed …
  useEffect(() => {
    if (!auto || !seen) return;
    if (!open) {
      const t = setTimeout(() => setOpen(true), CLOSED_MS);
      return () => clearTimeout(t);
    }
    let step = 0;
    const last = Math.min(gifts.length, MAX_STEPS) - 1;
    const t = setInterval(() => {
      if (step < last) { step += 1; goTo(step); return; }
      clearInterval(t);
      setOpen(false);
      setTimeout(() => goTo(0, false), 600); // behind the closed wrapping
    }, STEP_MS);
    return () => clearInterval(t);
  }, [auto, seen, open, gifts.length, goTo]);

  const takeOver = () => { if (auto) setAuto(false); if (!open) setOpen(true); };

  const onScroll = () => {
    const r = rail.current;
    if (!r) return;
    const mid = r.scrollLeft + r.clientWidth / 2;
    let best = 0, dist = Infinity;
    Array.from(r.children).forEach((c, i) => {
      const el = c as HTMLElement;
      const d = Math.abs(el.offsetLeft + el.clientWidth / 2 - mid);
      if (d < dist) { dist = d; best = i; }
    });
    setIdx(best);
  };

  const half = (side: "l" | "r") => (
    <span className="absolute inset-y-0 overflow-hidden transition-[transform,opacity] duration-700 ease-[cubic-bezier(.6,.02,.2,1)] motion-reduce:transition-none"
      style={{ width: side === "l" ? "calc(50% + 1px)" : "50%", [side === "l" ? "left" : "right"]: 0, transformOrigin: side === "l" ? "0% 100%" : "100% 100%", transform: open ? `translateX(${side === "l" ? "-104%" : "104%"}) rotate(${side === "l" ? "-9deg" : "9deg"})` : "none", opacity: open ? 0 : 1 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art} alt="" draggable={false} className="absolute inset-y-0 h-full max-w-none object-cover" style={{ width: side === "l" ? "calc(200% - 2px)" : "200%", [side === "l" ? "left" : "right"]: 0 }} />
    </span>
  );

  if (!gifts.length) return null;
  const current = gifts[Math.min(idx, gifts.length - 1)];
  return (
    <section className="pt-8" aria-label="Your gifts">
      <div className="flex items-center justify-between px-5">
        <h2 className="text-[26px] font-semibold tracking-[-0.015em]" style={{ color: "var(--ms-ink)" }}>Pick your gift</h2>
        <button type="button" onClick={() => { if (auto) takeOver(); else { goTo(0); setOpen(false); setAuto(true); } }}
          className="-mr-2 h-11 px-2 text-[14px] font-medium" style={{ color: "var(--ms-sub)" }}>
          {auto ? "Pause" : "Replay"}
        </button>
      </div>

      <div ref={box} onPointerDown={takeOver} onWheel={(e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) takeOver(); }} onKeyDown={takeOver}
        className="relative mt-2 h-[292px] select-none overflow-hidden">
        <div ref={rail} onScroll={onScroll} tabIndex={0} aria-label="Gifts, swipe to see more"
          className="absolute inset-0 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[11%] pb-5 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ opacity: open ? 1 : 0, transition: `opacity .25s ease ${open ? "0s" : ".45s"}` }}>
          {gifts.map((g, i) => (
            <article key={g.id} className="flex h-full w-full shrink-0 snap-center flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_16px_30px_-22px_rgba(23,28,45,.6)] ring-1 ring-[var(--ms-line)] transition-transform duration-500 motion-reduce:transition-none"
              style={{ transform: i === idx ? "none" : "scale(.95)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizedUrl(g.imageUrl, 640)} alt="" draggable={false} className="min-h-0 w-full flex-1 object-cover" />
              <div className="px-4 pb-4 pt-3">
                <p className="line-clamp-1 text-[14px] font-medium" style={{ color: "var(--ms-sub)" }}>{g.name}</p>
                <p className="mt-0.5 line-clamp-1 text-[20px] font-semibold leading-tight tracking-[-0.015em]" style={{ color: "var(--p)" }}>{g.line}</p>
              </div>
            </article>
          ))}
        </div>

        {/* The parcel, in two halves that swing apart */}
        <button type="button" onClick={takeOver} tabIndex={open ? -1 : 0} aria-hidden={open} aria-label="A wrapped gift. Tap to unwrap."
          className={`absolute inset-x-5 bottom-5 top-1 overflow-hidden rounded-[22px] ${open ? "pointer-events-none" : ""}`}>
          <span className={`absolute inset-0 ${!open && auto ? "tg-wiggle" : ""}`}>
            {half("l")}{half("r")}
            <span className="absolute bottom-7 left-5 max-w-[46%] truncate rounded-[5px] bg-white px-4 py-1 text-[26px] leading-tight text-[#2a1418] shadow-[0_3px_8px_rgba(70,40,15,.28)] transition-opacity duration-300"
              style={{ fontFamily: "'Caveat','Bradley Hand','Segoe Print',cursive", fontWeight: 600, transform: "rotate(8deg)", opacity: open ? 0 : 1 }}>{tag}</span>
          </span>
        </button>
      </div>

      <div className="flex justify-center gap-1.5" aria-hidden>
        {gifts.map((g, i) => <span key={g.id} className="h-1.5 rounded-full transition-all duration-300" style={{ width: i === idx ? 18 : 6, background: i === idx ? "var(--p)" : "var(--ms-line)" }} />)}
      </div>

      <div className="px-5 pt-4">
        <button type="button" onClick={() => { takeOver(); setChosen(idx); setShowCode(true); }}
          className="flex h-[54px] w-full items-center justify-center rounded-full px-5 text-[17px] font-semibold text-white transition active:scale-[.99]" style={{ background: "var(--p)" }}>
          {chosen === idx ? "Show my code" : "Choose this gift"}
        </button>
        <p className="mt-2.5 text-center text-[13px]" style={{ color: "var(--ms-sub)" }}>Example gifts. {clinicName} picks the real ones.</p>
      </div>
      {showCode && chosen != null && (
        <GiftCodeModal title={`${gifts[chosen].name}: ${gifts[chosen].line}`} code="GIFT25X" expiresAt={null} onClose={() => setShowCode(false)} />
      )}
      <span className="sr-only" aria-live="polite">{!auto && open ? `${current.name}: ${current.line}` : ""}</span>
    </section>
  );
}
