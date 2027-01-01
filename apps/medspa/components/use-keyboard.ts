"use client";
import { useEffect, useState } from "react";

/**
 * CP-342 · While someone types on a phone: the part of the screen the keyboard leaves free, else null.
 * iOS slides the page under the keyboard instead of resizing it, so a chat pinned to the bottom needs this to stay in view.
 */
export function useKeyboard(): { top: number; height: number } | null {
  const [free, setFree] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let tallest = vv.height, width = vv.width;
    const fit = () => {
      if (vv.width !== width) { width = vv.width; tallest = vv.height; } // turned sideways
      tallest = Math.max(tallest, vv.height);
      const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "");
      setFree(typing && vv.scale < 1.1 && tallest - vv.height > 140 ? { top: vv.offsetTop, height: vv.height } : null);
    };
    vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
  }, []);
  return free;
}
