"use client";
/**
 * components/agency/lead-magnet-funnel.tsx — CP-280 · Admin → Funnels → "Lead magnet for ads".
 *
 * One folder for the med spa ad funnel: a funnel chart of every stage (people who reached it in the
 * chosen range), then a card per page in the order an owner walks through them.
 * Single series, so one hue (brand ocean), no legend: each bar is labeled with its stage name and count.
 * Hover (or focus) a bar for "% of visitors" and "% from the step before".
 */
import { useState } from "react";
import { ChevronDown, Folder } from "lucide-react";

export type FunnelStage = { id: string; label: string; page: string; n: number | null; hint?: string };

export function LeadMagnetFolder({ stages, days, ranges, children, note }: {
  stages: FunnelStage[]; days: number; ranges: readonly number[]; children: React.ReactNode; note?: string | null;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-ocean/25 bg-gradient-to-b from-ocean-ice/70 to-white">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-ocean-ice">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0B5FD6] text-white"><Folder className="h-5 w-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-slate-900">Lead magnet for ads</span>
          <span className="block text-sm text-slate-600">Every step a med spa owner goes through after clicking a Meta ad, in order, with how many reached each one.</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-500 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-ocean-ice px-5 pb-6 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Funnel performance · last {days} days</h3>
            <div className="flex gap-1" role="group" aria-label="Date range">
              {ranges.map((d) => (
                <a key={d} href={`?days=${d}`} aria-current={d === days ? "true" : undefined}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${d === days ? "bg-ocean text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{d} days</a>
              ))}
            </div>
          </div>
          <FunnelChart stages={stages} />
          {note && <p className="mt-2 text-xs text-amber-700">{note}</p>}
          <h3 className="mt-7 text-sm font-semibold text-slate-900">The pages, in order</h3>
          <div className="mt-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
        </div>
      )}
    </section>
  );
}

const pct = (a: number, b: number) => (b > 0 ? `${a / b >= 0.1 ? Math.round((a / b) * 100) : ((a / b) * 100).toFixed(1)}%` : "–");

function FunnelChart({ stages }: { stages: FunnelStage[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = stages[0]?.n ?? 0;
  const max = Math.max(1, ...stages.map((s) => s.n ?? 0));
  // The biggest single drop between two stages (both counted, earlier one ≥ 5): where to look first.
  let worst = -1, worstRate = 2;
  stages.forEach((s, i) => {
    const prev = stages[i - 1]?.n;
    if (i && prev != null && prev >= 5 && s.n != null && s.n / prev < worstRate) { worstRate = s.n / prev; worst = i; }
  });

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
      <ol className="space-y-1.5" onMouseLeave={() => setHover(null)}>
        {stages.map((s, i) => {
          const prev = i ? stages[i - 1].n : null;
          const w = s.n == null ? 0 : Math.max((s.n / max) * 100, s.n > 0 ? 0.8 : 0);
          const on = hover === i;
          return (
            <li key={s.id} className="relative">
              <div tabIndex={0} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                aria-label={`${s.label}: ${s.n ?? "not tracked"}${i && s.n != null && prev ? `, ${pct(s.n, prev)} of the step before` : ""}`}
                className={`grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 rounded-lg px-2 py-1.5 outline-none sm:grid-cols-[minmax(0,14rem)_1fr_8.5rem] ${on ? "bg-slate-50" : ""} focus-visible:ring-2 focus-visible:ring-ocean/60`}>
                <span className="truncate text-[13px] text-slate-700"><span className="mr-1.5 tabular-nums text-slate-400">{i + 1}</span>{s.label}</span>
                <span className="relative h-6 rounded bg-slate-100">
                  {/* the bar: brand ocean, 4px rounded data end, anchored left */}
                  <span className="absolute inset-y-0 left-0 rounded-r-[4px] transition-[width] duration-500" style={{ width: `${w}%`, background: on ? "#06318F" : "#0B5FD6" }} />
                </span>
                <span className="flex items-baseline justify-end gap-2 text-right">
                  <b className="tabular-nums text-[14px] text-slate-900">{s.n ?? "–"}</b>
                  <span className={`w-14 tabular-nums text-[12px] ${i === worst ? "font-semibold text-rose-600" : "text-slate-500"}`}>
                    {i && s.n != null && prev != null ? pct(s.n, prev) : ""}
                  </span>
                </span>
              </div>
              {on && (
                <div role="tooltip" className="pointer-events-none absolute right-2 top-full z-10 mt-1 w-64 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg">
                  <div className="font-semibold">{s.label}</div>
                  <div className="mt-0.5 text-slate-300">{s.page}</div>
                  <div className="mt-1.5 tabular-nums">{s.n ?? "not tracked"} {s.n === 1 ? "owner" : "owners"}{top && s.n != null ? ` · ${pct(s.n, top)} of visitors` : ""}</div>
                  {i > 0 && s.n != null && prev != null && <div className="tabular-nums">{pct(s.n, prev)} of “{stages[i - 1].label}”</div>}
                  {s.hint && <div className="mt-1 text-slate-300">{s.hint}</div>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11.5px] text-slate-500">
        Each number counts owners who reached that step in the range. The % is from the step before{worst > 0 ? <>; <span className="font-semibold text-rose-600">red</span> marks the biggest drop</> : null}.
      </p>
    </div>
  );
}
