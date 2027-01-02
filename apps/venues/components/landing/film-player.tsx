"use client";
/**
 * components/landing/film-player.tsx — CP-339 · the demo film: a thumbnail, one tap, then the real video with
 * sound and controls. Nothing but the thumbnail loads before that (preload="none"). With `onBuild`, a card offers
 * the free app when the film ends. Used by the home page hero and the end of /medspa/app. File: DEMO_VIDEO.
 */
import { useRef, useState } from "react";
import { ArrowRight, Play, RotateCcw } from "lucide-react";
import { DEMO_VIDEO } from "@/lib/landing/medspa-funnel";
import { track } from "@/lib/landing/analytics";
import { cn } from "@/lib/utils";

export function FilmPlayer({ poster, source, eager = false, onBuild, playAt = "top-1/2", className }: {
  poster: string; source: string; eager?: boolean; onBuild?: () => void; /** where the play button sits, so it clears words on the thumbnail */ playAt?: string; className?: string;
}) {
  const vid = useRef<HTMLVideoElement>(null);
  const marks = useRef(new Set<number>());
  const [state, setState] = useState<"poster" | "playing" | "ended">("poster");
  function play() {
    const v = vid.current; if (!v) return;
    if (state === "poster") track("vsl_played", { source });
    if (state === "ended") v.currentTime = 0;
    setState("playing");
    v.play().catch(() => { /* the controls are showing, so a tap still starts it */ });
    v.focus({ preventScroll: true });
  }
  function onTime() {
    const v = vid.current; if (!v?.duration) return;
    const pct = (v.currentTime / v.duration) * 100;
    for (const [m, ev] of [[25, "vsl_25_percent"], [50, "vsl_50_percent"], [75, "vsl_75_percent"]] as const) {
      if (pct >= m && !marks.current.has(m)) { marks.current.add(m); track(ev, { source }); }
    }
  }
  return (
    <div className={cn("relative aspect-video w-full overflow-hidden bg-[#060A14]", className)}>
      <video ref={vid} src={DEMO_VIDEO.src} preload="none" playsInline controls={state === "playing"} tabIndex={state === "playing" ? 0 : -1}
        onTimeUpdate={onTime} onEnded={() => { track("vsl_completed", { source }); if (onBuild) setState("ended"); }}
        aria-label={DEMO_VIDEO.title} className="absolute inset-0 h-full w-full object-contain outline-none" />
      {state === "poster" && (
        <button type="button" onClick={play} className="s-focus group absolute inset-0" aria-label={`Play the video, ${DEMO_VIDEO.length}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster} alt="" width={1600} height={900} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.015]" />
          <span aria-hidden className={cn("absolute left-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#0B5FD6] shadow-[0_20px_50px_-10px_rgba(0,0,0,.6)] transition-transform group-hover:scale-105 sm:h-20 sm:w-20", playAt)}>
            <Play className="ml-0.5 h-5 w-5 fill-current sm:ml-1 sm:h-9 sm:w-9" />
          </span>
          <span aria-hidden className="absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-1 text-[13px] font-semibold tabular-nums text-white">{DEMO_VIDEO.length}</span>
        </button>
      )}
      {state === "ended" && onBuild && (
        <div className="absolute inset-0 grid place-items-center bg-[#04122E]/85 p-4 text-center text-white" role="status">
          <div>
            <p className="text-[1.3rem] font-bold tracking-[-0.02em] sm:text-[2rem]">Want to see yours?</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={onBuild} className="s-btn s-btn-light s-focus !h-12">Build my app free <ArrowRight className="h-4 w-4" aria-hidden /></button>
              <button type="button" onClick={play} className="s-focus inline-flex h-12 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-white/85 hover:text-white"><RotateCcw className="h-4 w-4" aria-hidden />Watch again</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
