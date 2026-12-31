"use client";
/**
 * components/site/film-hero.tsx — CP-339 · the top of atlas-engine.app: the headline, the demo film with its
 * thumbnail, and one button to the free app builder. The nav sits over it (white until you scroll).
 */
import { ArrowRight, Check } from "lucide-react";
import { DEMO_VIDEO } from "@/lib/landing/medspa-funnel";
import { FilmPlayer } from "@/components/landing/film-player";
import { OceanBackground } from "@/components/site/ocean-background";

export function FilmHero({ onStart, onFilmEnd }: { onStart: () => void; onFilmEnd: () => void }) {
  return (
    <section className="s-ocean relative -mt-[68px] overflow-hidden pb-16 pt-[100px] sm:pb-20 sm:pt-[116px]" aria-labelledby="film-title">
      <OceanBackground eager />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent to-[#02050D]/50" />
      <div className="s-wrap relative text-center">
        <h1 id="film-title" className="s-display s-load-1 mx-auto max-w-[17ch] text-balance !text-[clamp(2.35rem,1.4rem+3.2vw,4.3rem)] text-white">The 24/7 sales engine for your med spa.</h1>
        <p className="s-lead s-load-2 mx-auto mt-4 max-w-[36rem]">Your own app sells treatments and memberships, and brings patients back, even when the front desk is closed.</p>
        <FilmPlayer poster={DEMO_VIDEO.thumb} source="home_hero" eager playAt="top-[63%]" onBuild={onFilmEnd}
          className="s-load-3 mx-auto mt-8 max-w-[1000px] rounded-[18px] shadow-[0_50px_100px_-30px_rgba(2,20,70,.85)] ring-1 ring-white/25 sm:rounded-[28px]" />
        <p className="mt-3 text-[13px] text-white/70">{DEMO_VIDEO.note}</p>
        <div className="s-load-4 mt-7 flex flex-col items-center">
          <button type="button" onClick={onStart} className="s-btn s-btn-light s-focus group !h-16 !rounded-full !px-9 text-[1.1rem] sm:!px-12 sm:text-[1.2rem]">
            Build my app free <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" aria-hidden />
          </button>
          <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[14px] font-semibold text-white/90">
            {["No card needed", "Ready in about a minute", "Month to month"].map((t) => <li key={t} className="flex items-center gap-1.5"><Check className="h-4 w-4" strokeWidth={3} aria-hidden />{t}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}
