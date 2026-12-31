"use client";
/**
 * components/landing/demo-video.tsx — CP-338 · the full demo film at the end of /medspa/app, where the
 * "What the judges said" placeholder used to be. Nothing but the poster loads until it's played
 * (preload="none"), so the page stays light. File and copy: DEMO_VIDEO in lib/landing/medspa-funnel.ts.
 */
import { useRef, useState } from "react";
import { DEMO_VIDEO } from "@/lib/landing/medspa-funnel";
import { track } from "@/lib/landing/analytics";

export function DemoVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const onPlay = () => {
    if (started) return;
    setStarted(true);
    track("vsl_played", { source: "medspa-funnel-demo" });
  };
  return (
    <section aria-labelledby="demo-h" className="bg-[var(--s-soft)] py-16 sm:py-24">
      <div className="s-wrap">
        <div className="mx-auto max-w-[44rem] text-center">
          <h2 id="demo-h" className="text-[clamp(2rem,1.3rem+2.6vw,3.4rem)] font-bold leading-[1.05] tracking-[-0.035em] text-[#0B1B2B]">{DEMO_VIDEO.title}</h2>
          <p className="mx-auto mt-4 max-w-[34rem] text-[17px] leading-relaxed text-[#3A4A5C]">{DEMO_VIDEO.sub}</p>
        </div>
        <div className="relative mx-auto mt-10 aspect-video max-w-[1080px] overflow-hidden rounded-2xl bg-[#060A14] shadow-[0_40px_90px_-50px_rgba(2,20,70,.6)] ring-1 ring-black/5 sm:rounded-[28px]">
          <video ref={ref} src={DEMO_VIDEO.src} poster={DEMO_VIDEO.poster} preload="none" playsInline controls={started}
            onPlay={onPlay} aria-label={DEMO_VIDEO.title} className="absolute inset-0 h-full w-full object-contain" />
          {!started && (
            <button type="button" onClick={() => { void ref.current?.play(); }} className="s-focus group absolute inset-0 grid place-items-center" aria-label={`Play video: ${DEMO_VIDEO.title}`}>
              <span aria-hidden className="grid h-16 w-16 place-items-center rounded-full bg-white text-[#0B5FD6] shadow-[0_16px_40px_-12px_rgba(0,0,0,.7)] transition-transform group-hover:scale-105 sm:h-20 sm:w-20">
                <svg viewBox="0 0 24 24" className="ml-1 h-8 w-8"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
              </span>
              <span aria-hidden className="absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-1 text-[13px] font-semibold tabular-nums text-white">{DEMO_VIDEO.length}</span>
            </button>
          )}
        </div>
        <p className="mt-4 text-center text-[13px] text-[#5B6878]">{DEMO_VIDEO.note}</p>
      </div>
    </section>
  );
}
