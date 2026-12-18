"use client";
/**
 * TrioVideo — CP-237 · three real med spa previews on 3D phones (Rewards / Memberships / Treatments),
 * a seamless 6 s loop rendered in Blender (Claude Resolve Editor/projects/medspa-trio-3d).
 * CP-306: the same render composited over the dark fluted-glass backdrops (Blender, see
 * public/landing/bg): backdrop="glass" → medspa-trio/fluted, backdrop="swirl" → medspa-trio/swirl.
 * Each folder has the WebM + MP4 + poster + animated WebP set; the grain is baked into the backdrop only, so the
 * phone screens stay crisp. Drawn as a rounded dark card.
 * The three practices OK'd for public use by Andrew, 2026-11-08. Reduced motion → the still poster.
 *
 * Always moves: a muted <video> is refused autoplay in iPhone Low Power Mode, data-saver modes and
 * some in-app browsers (Instagram / Facebook), which leaves only the poster. When play() is refused,
 * or the video has loaded but sits paused, it swaps to the animated WebP, which browsers animate
 * everywhere, like a GIF. Most visitors never load it.
 *
 * CP-251 · load speed (most ad traffic is a phone on cellular):
 *   · phones get 720 px files (trio-720.webm 220 KB / .mp4 200 KB, poster 22 KB) instead of 1280 px
 *     (667 / 502 / 53 KB); computers keep the 1280 px video. Chosen by <source media>.
 *   · (CP-313: replaced, it starts right away now) the video didn't start downloading until the page had loaded (preload="none", play() after the
 *     load event), so the search box, fonts and code get the bandwidth first. The poster shows meanwhile.
 *   · the fallback no longer fires just because a slow connection hasn't finished the video: it needs
 *     a refusal, or a video that has data and still isn't playing. On a phone it's the 640 px
 *     version (1.3 MB, was 2.9 MB).
 *
 * CP-312: clip="scan" plays loop A instead (public/landing/medspa-scan, Claude Resolve Editor/projects/medspa-scan-3d):
 *   Med Spa SLO's real website on a floating browser is scanned, its logo, menu, photo and brand colour fly
 *   into a phone, and the phone builds into their real Atlas app (med.atlas-engine.app/medspa-slo) and scrolls.
 *   Same file set and sizes as the trio; 9 s loop.
 * CP-313: starts right away (no waiting for the whole page's load event: on an ad click that wait was seconds of
 *   still poster), the posters are the loop's first frame (no jump when it starts), preload="auto", and the video
 *   ignores taps (no iOS play button / fullscreen / stall when someone taps it).
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const BASE = "/landing/medspa-trio";
const PHONE = "(max-width: 767px)";

const CLIPS = {
  trio: { name: "trio", label: "Three med spa apps on phones: a rewards card, a membership page and a treatment menu" },
  scan: { name: "scan", label: "A med spa's website being scanned, its logo, menu, photos and brand color flying into a phone that builds into the spa's own app" },
} as const;

export function TrioVideo({ className = "", backdrop = "glass", clip = "trio" }: { className?: string; backdrop?: "glass" | "swirl"; clip?: keyof typeof CLIPS }) {
  const DIR = clip === "scan" ? "/landing/medspa-scan" : `${BASE}/${backdrop === "swirl" ? "swirl" : "fluted"}`;
  const N = CLIPS[clip].name;
  const ref = useRef<HTMLVideoElement>(null);
  const [fallback, setFallback] = useState<null | "phone" | "wide">(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return; // the poster stays
    let done = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    const swap = () => { if (!done) { done = true; setFallback(window.matchMedia?.(PHONE).matches ? "phone" : "wide"); } };
    const playing = () => !v.paused && v.currentTime > 0;
    const ok = () => { done = true; if (t) clearTimeout(t); };
    // Has data but isn't playing 2 s later: refused without saying so (some webviews). Swap.
    const check = () => { if (t) clearTimeout(t); t = setTimeout(() => { if (!done && v.readyState >= 2 && !playing()) swap(); }, 2000); };
    const start = () => {
      v.play().catch((e: unknown) => { if ((e as { name?: string })?.name === "NotAllowedError") swap(); else check(); });
      check();
    };
    v.addEventListener("playing", ok);
    v.addEventListener("canplay", check);
    start();
    return () => {
      if (t) clearTimeout(t);
      v.removeEventListener("playing", ok);
      v.removeEventListener("canplay", check);
    };
  }, []);

  const cls = "pointer-events-none block h-auto w-full select-none";
  const card = cn("overflow-hidden rounded-[22px] bg-[#03060F] ring-1 ring-white/10 shadow-[0_40px_80px_-36px_rgba(2,8,30,.7)]", className);
  const label = CLIPS[clip].label;
  if (fallback) {
    const phone = fallback === "phone";
    return (
      <div className={card}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${DIR}/${N}${phone ? "-anim-640.webp" : "-anim.webp"}`} alt={label} width={phone ? 640 : 960} height={phone ? 394 : 590} className={cls} />
      </div>
    );
  }
  return (
    <div className={card}>
      <video ref={ref} muted loop playsInline disablePictureInPicture preload="auto" poster={`${DIR}/${N}-poster-720.webp`} width={1280} height={788} aria-label={label} className={cls}>
        <source src={`${DIR}/${N}-720.webm`} type="video/webm" media={PHONE} />
        <source src={`${DIR}/${N}-720.mp4`} type="video/mp4" media={PHONE} />
        <source src={`${DIR}/${N}.webm`} type="video/webm" />
        <source src={`${DIR}/${N}.mp4`} type="video/mp4" />
      </video>
    </div>
  );
}
