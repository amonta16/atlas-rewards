"use client";
import { useMemo, useState } from "react";
import { optimizedUrl } from "@atlas/core/img";
import type { MedspaTreatment } from "@/lib/medspa";
import { fromPrice, priceLabel } from "@/lib/plans";
import { area, areasOf } from "@/lib/treatment-areas";
import { IcDown, IcFilter, IcSearch, IcClose } from "./icons";
import { GlideLink } from "./glide";
import { SaveButton } from "./save-button";

const SORTS = { featured: "Featured", low: "Price: low to high", high: "Price: high to low", az: "A to Z" } as const;
type Sort = keyof typeof SORTS;

export function TreatmentList({ slug, clinicId, treatments, saved, initialCategory, autoFocus }: {
  slug: string; clinicId: string; treatments: MedspaTreatment[]; initialCategory: string | null; autoFocus?: boolean;
  /** Saved keys; null = no Save buttons (CP-342). */
  saved: string[] | null;
}) {
  const cats = useMemo(() => Array.from(new Set(treatments.map((t) => t.category))), [treatments]);
  const [cat, setCat] = useState<string | null>(initialCategory && cats.includes(initialCategory) ? initialCategory : null);
  const [sort, setSort] = useState<Sort>("featured");
  const [q, setQ] = useState("");
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(!!initialCategory);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = treatments.filter((t) => (!cat || t.category === cat) && (!needle || `${t.name} ${t.category} ${t.description} ${areasOf(t).map((a) => area(a).label).join(" ")}`.toLowerCase().includes(needle)));
    const price = (t: MedspaTreatment) => t.price_cents ?? Number.MAX_SAFE_INTEGER;
    if (sort === "low") list.sort((a, b) => price(a) - price(b));
    if (sort === "high") list.sort((a, b) => (b.price_cents ?? -1) - (a.price_cents ?? -1));
    if (sort === "az") list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [treatments, cat, sort, q]);

  return (
    <div>
      <div className="flex items-center justify-between px-5 pt-3">
        <button type="button" onClick={() => setFilterOpen((v) => !v)} className="flex h-11 items-center gap-1.5 text-[15.5px] font-medium">
          <IcFilter className="h-[18px] w-[18px]" /> Filter{cat ? ` · ${cat}` : ""}
        </button>
        <div className="relative">
          <button type="button" onClick={() => setSortOpen((v) => !v)} className="flex h-11 items-center gap-1 text-[15.5px] font-medium">
            Sort <IcDown className="h-4 w-4" strokeWidth={2.2} />
          </button>
          {sortOpen && (
            <div data-glide-pop className="absolute right-0 top-10 z-20 w-52 animate-rise overflow-hidden rounded-[14px] bg-white py-1 shadow-card ring-1 ring-line">
              {(Object.keys(SORTS) as Sort[]).map((k) => (
                <button key={k} type="button" onClick={() => { setSort(k); setSortOpen(false); }}
                  className={`block w-full px-5 py-2.5 text-left text-[16px] ${sort === k ? "font-semibold" : "text-sub"}`}>{SORTS[k]}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {filterOpen && (
        <div className="animate-rise px-5 pb-1 pt-2">
          <label className="flex h-[52px] items-center gap-2 rounded-[14px] bg-white px-3.5 ring-1 ring-line">
            <IcSearch className="h-[18px] w-[18px] text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search treatments" autoFocus={autoFocus}
              className="h-full flex-1 bg-transparent text-[16.5px] outline-none placeholder:text-faint" />
            {q && <button type="button" onClick={() => setQ("")} aria-label="Clear"><IcClose className="h-4 w-4 text-faint" /></button>}
          </label>
          <div className="no-scrollbar -mx-5 mt-2.5 flex gap-2 overflow-x-auto px-5">
            {[null, ...cats].map((c) => (
              <button key={c ?? "all"} type="button" onClick={() => setCat(c)}
                className={`h-10 shrink-0 rounded-full px-4 text-[15px] font-medium ${cat === c ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-line"}`}>
                {c ?? "All"}
              </button>
            ))}
          </div>
        </div>
      )}

      <div data-glide-list className="space-y-4 px-5 pt-3">
        {shown.map((t, i) => (
          <div key={t.id} className="relative animate-rise" style={{ animationDelay: `${Math.min(i, 6) * 35}ms` }}>
          <GlideLink glideKey={`t:${t.id}`} href={`/${slug}/shop/treatment/${t.id}`} className="block overflow-hidden rounded-[18px] bg-white">
            <div data-glide="media" className="aspect-[13/6] overflow-hidden bg-tint">
              {t.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={optimizedUrl(t.image_url, 720)} alt="" className="h-full w-full object-cover" loading={i < 2 ? "eager" : "lazy"} />
              )}
            </div>
            <div className="px-5 pb-6 pt-5">
              <span className="pill-soft">Treatment</span>
              <h3 data-glide="title" className="mt-2.5 w-fit text-[20px] font-semibold tracking-[-0.01em]">{t.name}</h3>
              <p className="mt-1 line-clamp-2 text-[15px] leading-snug text-sub">{t.description}</p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[15px]">
                {areasOf(t).slice(0, 3).map((a) => <span key={a} className="rounded-full px-3.5 py-1.5 ring-1 ring-line">{area(a).label}</span>)}
                {t.duration_minutes > 0 && <span className="px-1 text-sub">{t.duration_minutes} min</span>}
              </div>
              <p className="mt-4 flex items-center gap-3 text-[17px]">
                <span className="text-sub">{fromPrice(t)}</span>
                {t.member_price_cents ? <><span className="h-3.5 w-px bg-line" /><span className="font-semibold">{priceLabel(t.member_price_cents)} for Members</span></> : null}
              </p>
            </div>
          </GlideLink>
          {saved && <SaveButton slug={slug} clinicId={clinicId} itemKey={`t:${t.id}`} name={t.name} saved={saved.includes(`t:${t.id}`)} className="absolute right-2.5 top-2.5" />}
          </div>
        ))}
        {shown.length === 0 && <p className="py-16 text-center text-[16.5px] text-sub">No treatments match. Try another search.</p>}
      </div>
    </div>
  );
}
