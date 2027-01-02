"use client";
/**
 * CP-345 · Shop → Browse: the body areas and concerns this menu covers, as small pictures in two rows.
 * Tap one to see only those treatments; tap it again for everything. The choice stays in the address, so Back keeps it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { optimizedUrl } from "@atlas/core/img";
import type { MedspaTreatment } from "@/lib/medspa";
import { fromPrice } from "@/lib/plans";
import { areasOf, areasOnMenu } from "@/lib/treatment-areas";
import { AreaArt } from "./area-art";
import { GlideLink } from "./glide";

export function AreaBrowser({ base, treatments, initial }: { base: string; treatments: MedspaTreatment[]; initial: string | null }) {
  const areas = useMemo(() => areasOnMenu(treatments), [treatments]);
  const [pick, setPick] = useState<string | null>(initial);
  const rail = useRef<HTMLDivElement>(null);
  const chosen = areas.find((a) => a.id === pick) ?? null;
  // Back from a treatment: the address still has the choice. Bring its picture into view.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("area");
    setPick(id);
    const el = id ? rail.current?.querySelector<HTMLElement>(`[data-area="${CSS.escape(id)}"]`) : null;
    if (el && rail.current) rail.current.scrollLeft = el.offsetLeft - (rail.current.clientWidth - el.offsetWidth) / 2;
  }, []);
  function choose(id: string) {
    const next = pick === id ? null : id;
    setPick(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("area", next); else url.searchParams.delete("area");
    window.history.replaceState(window.history.state, "", url);
  }
  const shown = chosen ? treatments.filter((t) => areasOf(t).includes(chosen.id)) : treatments;
  if (!treatments.length) return null;

  return (
    <>
      {areas.length > 1 && (
        <div ref={rail} role="group" aria-label="Browse by area or concern" className={`no-scrollbar relative mt-5 grid auto-cols-[104px] grid-flow-col gap-2.5 overflow-x-auto px-5 py-0.5 ${areas.length > 3 ? "grid-rows-2" : ""}`}>
          {areas.map((a) => {
            const on = chosen?.id === a.id;
            return (
              <button key={a.id} type="button" data-area={a.id} aria-pressed={on} onClick={() => choose(a.id)}
                className={`flex h-[96px] flex-col items-center justify-center gap-1 rounded-[12px] bg-white px-1 transition active:scale-[0.97] ${on ? "font-semibold ring-2 ring-inset ring-ink" : "font-medium"}`}>
                <AreaArt id={a.id} className="h-[46px] w-[46px] text-ink" />
                <span className="whitespace-nowrap text-[14px] leading-tight">{a.label}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="px-5 pt-8" aria-live="polite">
        <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.015em]">{chosen ? chosen.label : "All treatments"}</h2>
        {chosen && <p className="mt-1.5 text-[16px] leading-snug text-sub">{chosen.line}</p>}
      </div>
      <div key={chosen?.id ?? "all"} className="mt-4 grid animate-rise grid-cols-2 gap-3 px-5">
        {shown.map((t) => (
          <GlideLink key={t.id} glideKey={`t:${t.id}`} href={`${base}/shop/treatment/${t.id}`} className="min-w-0 overflow-hidden rounded-[14px] bg-white">
            <div data-glide="media" className="aspect-square overflow-hidden bg-tint">
              {t.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={optimizedUrl(t.image_url, 420)} alt="" className="h-full w-full object-cover" loading="lazy" />
              )}
            </div>
            <div className="px-3.5 pb-4 pt-3">
              <p data-glide="title" className="line-clamp-2 w-fit text-[16px] font-medium leading-snug">{t.name}</p>
              <p className="mt-1 text-[15px] text-sub">{fromPrice(t)}</p>
            </div>
          </GlideLink>
        ))}
      </div>
    </>
  );
}
