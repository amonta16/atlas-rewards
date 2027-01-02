"use client";
import { useEffect, useState } from "react";

/** How far a bar pinned to the bottom sits above the real bottom of the screen. 0 while typing, zoomed in, or when nothing is wrong. */
export function barGap(v: { offsetTop: number; height: number; scale: number }, barBottom: number, typing: boolean): number {
  if (typing || v.scale > 1.05) return 0;
  const gap = Math.round(v.offsetTop + v.height - barBottom);
  return gap > 0 && gap < 400 ? gap : 0;
}

/**
 * CP-347 · iPhones can keep the page slid up after the keyboard closes, which leaves a pinned bottom bar floating
 * above the edge. A 1px nudge makes the phone measure again; until it does, the bar is moved down by the gap.
 */
export function useBarDrop(ref: React.RefObject<HTMLElement>): number {
  const [drop, setDrop] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let now = 0, timer = 0;
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
    const fit = () => {
      if (!ref.current) return;
      const next = barGap(vv, ref.current.getBoundingClientRect().bottom - now, typing());
      if (next !== now) { now = next; setDrop(next); }
    };
    const closed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!typing() && vv.scale < 1.05 && vv.offsetTop > 0) { window.scrollBy(0, 1); window.scrollBy(0, -1); }
        fit();
      }, 350);
    };
    vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
    window.addEventListener("scroll", fit, { passive: true });
    document.addEventListener("focusout", closed);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit);
      window.removeEventListener("scroll", fit); document.removeEventListener("focusout", closed);
    };
  }, [ref]);
  return drop;
}
