"use client";
/**
 * Lead-magnet audit, step 2 · the money screen (/p/<slug>), around the real app:
 *
 *   PreviewStage  the phone, plus
 *     · "Wrong logo or color? Fix it": one tap, always there (a wrong logo kills "this is mine")
 *     · (the test push was removed in CP-245: the launch-bonus tiles sit under the phone now)
 *     · while the build is still adding treatments (phase 2), the app reloads itself when they land
 *   CtaBar  two equal buttons, always on screen on a phone: [Book 15 min] [Just look around]
 *
 * Calls go to the venue site's API (apiOrigin, CORS locked to this origin).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneFrame } from "./phone-frame";
import { previewEvent } from "@/lib/preview-event";
import { BookButton, hms, useBonusState, type OwnerMode } from "./launch-bonus";
import { LAUNCH_CALL } from "@/lib/offer";

export function PreviewStage({ slug, businessName, logoUrl, primary, apiOrigin, owner = false }: {
  slug: string; businessName: string; logoUrl: string | null; primary: string; apiOrigin: string; owner?: boolean;
}) {
  const router = useRouter();
  const [frameKey, setFrameKey] = useState(0);
  const [enriching, setEnriching] = useState(false);
  const [fixOpen, setFixOpen] = useState(false);
  const reload = useCallback(() => { setFrameKey((k) => k + 1); router.refresh(); }, [router]);

  // Audit step 7: their app is on screen (the render-to-book denominator).
  // Not in the owner view (CP-245.4): that's Andrew looking, not the owner.
  useEffect(() => { if (!owner) previewEvent(apiOrigin, slug, "app_rendered"); }, [apiOrigin, slug, owner]);

  // Build phase 2: brand is live, treatments and photos still coming. Reload once they land.
  useEffect(() => {
    let stop = false;
    let was = false;
    (async () => {
      for (let i = 0; i < 60 && !stop; i++) {
        try {
          const r = await fetch(`${apiOrigin}/api/preview/status?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
          const j = (await r.json().catch(() => ({}))) as { enriching?: boolean };
          if (stop) return;
          setEnriching(!!j.enriching);
          if (j.enriching) was = true;
          else { if (was) reload(); return; }
        } catch { return; }
        await new Promise((res) => setTimeout(res, 4000));
      }
    })();
    return () => { stop = true; };
  }, [apiOrigin, slug, reload]);

  return (
    <div id="pv-phone" className="mx-auto w-full max-w-[418px] scroll-mt-20">
      {/* Above the phone, not on it: on the frame it covered the status-bar icons. */}
      <div className="mb-2.5 flex justify-center">
        <button type="button" onClick={() => setFixOpen(true)}
          className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-ink shadow-soft ring-1 ring-line active:scale-[.98]">
          Wrong logo or color? <span style={{ color: primary }}>Fix it</span>
        </button>
      </div>
      <div className="relative">
        <PhoneFrame key={frameKey} src={`/${slug}`} title={`${businessName} app preview`}
          overlay={enriching ? (
            // CP-315: photos + treatments still landing: cover the example stand-ins instead of showing them, then swap once.
            <div className="absolute inset-0 z-20 grid place-items-center bg-white/80 backdrop-blur-xl" role="status">
              <div className="flex flex-col items-center gap-4 text-center">
                <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-[#D7DEE8] border-t-[#0B5FD6]" aria-hidden />
                <p className="text-[19px] font-semibold text-ink">Adding your photos<br />and treatments&hellip;</p>
              </div>
            </div>
          ) : undefined} />
      </div>
      {enriching && <p className="mt-3 text-center text-[13px] font-medium text-sub" role="status">Adding your treatments and photos… the app updates by itself.</p>}
      {fixOpen && <BrandFix slug={slug} primary={primary} apiOrigin={apiOrigin} onClose={() => setFixOpen(false)} onSaved={() => { setFixOpen(false); reload(); }} />}
    </div>
  );
}

/** Shrinks a picked image to ≤ 1024 px PNG in the browser, so uploads stay small. */
async function toPngDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SWATCHES = ["#1F3A5F", "#0B5FD6", "#447F72", "#7A3E5B", "#B5651D", "#2E2723"];

function BrandFix({ slug, primary, apiOrigin, onClose, onSaved }: { slug: string; primary: string; apiOrigin: string; onClose: () => void; onSaved: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [color, setColor] = useState(primary);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function save() {
    setErr(null);
    setBusy(true);
    try {
      const body: Record<string, string> = { slug };
      if (file) body.logo_data = await toPngDataUrl(file);
      else if (link.trim()) body.logo_url = link.trim();
      if (color.toLowerCase() !== primary.toLowerCase()) body.primary = color;
      if (Object.keys(body).length === 1) { setErr("Upload a logo or pick a color."); return; }
      const r = await fetch(`${apiOrigin}/api/preview/brand`, { method: "POST", mode: "cors", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) { setErr(j.error ?? "Couldn't save. Please try again."); return; }
      onSaved();
    } catch {
      setErr("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="pv-fix-title" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-[28px] bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-card sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 id="pv-fix-title" className="text-[19px] font-semibold">Fix your logo and color</h2>
          <button type="button" onClick={onClose} className="rounded-full px-2 py-1 text-[14px] text-sub" aria-label="Close">Close</button>
        </div>
        <p className="mt-1 text-[13.5px] text-sub">Your app updates as soon as you save.</p>

        <p className="mt-5 text-[14px] font-semibold">Logo</p>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setLink(""); }} />
        <button type="button" onClick={() => fileRef.current?.click()} className="mt-2 flex h-12 w-full items-center justify-center rounded-2xl border border-dashed border-line text-[15px] font-semibold text-ink">
          {file ? `Selected: ${file.name.slice(0, 32)}` : "Upload your logo"}
        </button>
        <input value={link} onChange={(e) => { setLink(e.target.value); setFile(null); }} inputMode="url" placeholder="…or paste a link to it"
          className="mt-2 h-11 w-full rounded-2xl border border-line px-4 text-[15px] focus:outline-none focus:ring-2 focus:ring-black/10" />

        <p className="mt-5 text-[14px] font-semibold">Brand color</p>
        <div className="mt-2 flex items-center gap-2">
          {SWATCHES.map((c) => (
            <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Use ${c}`} className={`h-9 w-9 rounded-full ring-offset-2 ${color.toLowerCase() === c.toLowerCase() ? "ring-2 ring-black" : ""}`} style={{ background: c }} />
          ))}
          <label className="relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full ring-1 ring-line" aria-label="Pick any color" style={{ background: color }}>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            <span className="text-[16px] font-bold text-white mix-blend-difference">+</span>
          </label>
        </div>

        {err && <p role="alert" className="mt-4 text-[14px] font-medium text-red-700">{err}</p>}
        <button type="button" onClick={save} disabled={busy} className="mt-5 h-[52px] w-full rounded-full text-[16px] font-semibold text-white disabled:opacity-50" style={{ background: color }}>
          {busy ? "Saving…" : "Save and update my app"}
        </button>
      </div>
    </div>
  );
}

/**
 * Two equal buttons, side by side, always on screen on a phone (a bar at the bottom); inline
 * on a computer. No third option. A taken area swaps Book for the waitlist.
 */
export function CtaBar({ walkthroughUrl, primary, taken, bonus }: { walkthroughUrl: string; primary: string; taken: boolean; bonus?: { apiOrigin: string; slug: string; owner?: OwnerMode } }) {
  // CP-245: while the launch-bonus window runs, Book says what booking now earns.
  const { left, claimed } = useBonusState(bonus?.apiOrigin ?? "", bonus?.slug ?? "", !!bonus && !taken, bonus?.owner ?? null);
  const look = () => {
    const el = document.getElementById("pv-phone");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => el?.querySelector("iframe")?.focus(), 450);
  };
  // CP-314: on a phone the Book button takes most of the bar and looks like the main thing to tap (blue
  // gradient, arrow, a light sweep, the bonus clock under it); "Look around" is the small second choice.
  // On a computer the bar is gone: the Book card beside the phone has the button (BookCard).
  if (taken) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-white/95 px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom,0px))] pt-2.5 backdrop-blur sm:hidden">
        <a href={walkthroughUrl} className="mx-auto flex h-[58px] max-w-md items-center justify-center rounded-2xl text-[15.5px] font-semibold text-white" style={{ background: primary }}>Join the waitlist</a>
      </div>
    );
  }
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-white/95 px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom,0px))] pt-2.5 backdrop-blur sm:hidden">
      <div className="mx-auto grid max-w-md grid-cols-[1fr_auto] items-stretch gap-2">
        <BookButton href={walkthroughUrl} compact className="!gap-2 !py-2.5 !pl-4 !pr-2"
          sub={claimed ? "bonuses locked in" : left !== null ? <><span className="max-[369px]:hidden">3 bonuses free · </span><span className="whitespace-nowrap font-mono tabular-nums">{hms(left)}</span></> : `${LAUNCH_CALL.minutes} min · Launch Plan`} />
        <button type="button" onClick={look} className="flex w-[84px] flex-col items-center justify-center rounded-2xl bg-white px-1 text-center leading-tight text-ink ring-1 ring-line active:scale-[.98]">
          <span className="text-[13.5px] font-semibold">Look around</span>
          <span className="text-[11px] font-medium text-sub">your app</span>
        </button>
      </div>
    </div>
  );
}
