"use client";
/**
 * "Hurray! You just earned 280 points": full-screen, one button to the points.
 *
 * Choreography (CP-304): the black screen fades in, the headline rises, the number springs in and
 * counts up from 0 with an ease-out, and confetti in the clinic's colours bursts as it lands (a short
 * buzz on Android). Closing fades it out instead of cutting. Reduced motion: the final number, no
 * count, no confetti.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { Portal } from "./portal";

const COUNT_MS = 1100;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** The clinic's brand colour. The overlay renders at the end of <body>, outside the clinic's --p. */
function brandColour(): string {
  const el = document.querySelector<HTMLElement>("[style*='--p:']");
  return (el ? getComputedStyle(el).getPropertyValue("--p") : "").trim() || "#1e5bd8";
}

export function EarnedOverlay({ points, clinic, href, onDone, onceKey }: { points: number; clinic: string; href?: string; onDone?: () => void; /** Only celebrate this once on this device (a reload or Back won't replay it). */ onceKey?: string }) {
  const [open, setOpen] = useState(!onceKey);
  const [leaving, setLeaving] = useState(false);
  const [shown, setShown] = useState(0);
  const [landed, setLanded] = useState(false);
  const raf = useRef(0);

  useEffect(() => {
    if (!onceKey) return;
    const key = `ms_earned_${onceKey}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch { /* storage blocked: show it anyway */ }
    setOpen(true);
  }, [onceKey]);

  useEffect(() => {
    if (!open || points <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(points); setLanded(true); return; }
    const brand = brandColour();
    const colors = [brand, "#ffffff", "#F5C451", brand];
    const burst = (o: confetti.Options) => confetti({ zIndex: 90, colors, ticks: 260, gravity: 0.9, scalar: 1.05, disableForReducedMotion: true, ...o });
    // Starts after the headline has risen, so the eye goes headline → number.
    const start = performance.now() + 280;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
      setShown(Math.round(points * easeOut(t)));
      if (t < 1) { raf.current = requestAnimationFrame(tick); return; }
      setLanded(true);
      burst({ particleCount: 110, spread: 100, startVelocity: 38, origin: { y: 0.42 } });
      burst({ particleCount: 45, angle: 60, spread: 60, startVelocity: 46, origin: { x: 0, y: 0.6 } });
      burst({ particleCount: 45, angle: 120, spread: 60, startVelocity: 46, origin: { x: 1, y: 0.6 } });
      try { navigator.vibrate?.(18); } catch { /* not supported */ }
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [open, points]);

  if (!open || points <= 0) return null;
  const close = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => { setOpen(false); onDone?.(); }, 220);
  };
  const btn = "flex h-[52px] w-full items-center justify-center rounded-[14px] bg-white text-[16px] font-semibold text-ink transition active:scale-[0.98]";
  return (
    <Portal>
      <div role="dialog" aria-modal aria-label={`You just earned ${points} ${clinic} points`}
        className={`fixed inset-0 z-[80] mx-auto flex max-w-md animate-fade flex-col bg-black px-7 text-center text-white transition-opacity duration-200 ease-out ${leaving ? "opacity-0" : "opacity-100"}`}>
        <div className="flex flex-1 flex-col items-center justify-center pb-10">
          <p className="animate-rise text-[18px] font-semibold leading-snug">Hurray!<br />You just earned</p>
          <p className={`earned-pop mt-2 text-[92px] font-extrabold leading-none tracking-[-0.03em] tabular-nums ${landed ? "earned-land" : ""}`}>
            {shown.toLocaleString("en-US")}
          </p>
          <p className="mt-2 text-[16px] font-semibold transition-[opacity,transform] duration-500 ease-out" style={{ opacity: landed ? 1 : 0, transform: landed ? "none" : "translateY(6px)" }}>{clinic} points</p>
        </div>
        <div className="pb-[calc(2rem+env(safe-area-inset-bottom,0px))] transition-opacity duration-500" style={{ opacity: landed ? 1 : 0.35 }}>
          {href
            ? <Link href={href} onClick={close} className={btn}>See my points</Link>
            : <button type="button" onClick={close} className={btn}>See my points</button>}
        </div>
      </div>
    </Portal>
  );
}
