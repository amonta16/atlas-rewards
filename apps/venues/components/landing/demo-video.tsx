/**
 * components/landing/demo-video.tsx — CP-338 · the full demo film at the end of /medspa/app, where the
 * "What the judges said" placeholder used to be. File and copy: DEMO_VIDEO in lib/landing/medspa-funnel.ts.
 */
import { DEMO_VIDEO } from "@/lib/landing/medspa-funnel";
import { FilmPlayer } from "@/components/landing/film-player";

export function DemoVideo() {
  return (
    <section aria-labelledby="demo-h" className="bg-[var(--s-soft)] py-16 sm:py-24">
      <div className="s-wrap">
        <div className="mx-auto max-w-[44rem] text-center">
          <h2 id="demo-h" className="text-[clamp(2rem,1.3rem+2.6vw,3.4rem)] font-bold leading-[1.05] tracking-[-0.035em] text-[#0B1B2B]">{DEMO_VIDEO.title}</h2>
          <p className="mx-auto mt-4 max-w-[34rem] text-[17px] leading-relaxed text-[#3A4A5C]">{DEMO_VIDEO.sub}</p>
        </div>
        <FilmPlayer poster={DEMO_VIDEO.poster} source="medspa-funnel-demo"
          className="mx-auto mt-10 max-w-[1080px] rounded-2xl shadow-[0_40px_90px_-50px_rgba(2,20,70,.6)] ring-1 ring-black/5 sm:rounded-[28px]" />
        <p className="mt-4 text-center text-[13px] text-[#5B6878]">{DEMO_VIDEO.note}</p>
      </div>
    </section>
  );
}
