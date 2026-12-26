"use client";
/**
 * CP-326 · One post idea, ready to approve: the picture (drawn here on a canvas in the clinic's own
 * colors), the caption and the shot list. Nothing is uploaded or posted: staff save the picture and
 * copy the caption.
 *
 * Photos: none by default. The team's pool offers only shots marked OK for promos with no patient in
 * them; the treatment's menu photo needs a tick that no patient shows without written OK. The
 * before/after gallery is never offered.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { claimIn } from "@/lib/atlas-claims";
import type { ContentIdea } from "@/lib/atlas";
import { avoided, LOOKS, type Brand, type Look } from "@/lib/atlas-brand";
import { brandTone } from "@/lib/brand-tone";
import { livePoolApi, demoPoolApi, type PoolAsset } from "@/lib/content-pool";
import { Modal } from "../desk/ui";
import { useAtlasState } from "./says";
import { AtlasHead } from "./head";

type Photo = { id: string; url: string; from: "menu" | "pool" };
export const FORMAT_NOTE = { Reel: "Reel", Photo: "Photo post", Story: "Story" } as const;

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = []; let cur = "";
  for (const w of text.split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > max) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
const loadImage = (url: string) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => no(new Error("photo")); i.src = url;
});

type Post = { kicker: string; headline: string; tall: boolean; clinic: string; color: string; look: Look; photo: string | null; icon: string | null };

/**
 * Draws the post in one of three looks: Bold (brand color or full photo, white words), Soft (a pale tint,
 * the photo in a rounded frame) and Clean (white, the photo on top). Throws when the photo can't be read
 * (another site's image, a deleted file); a clinic icon that can't be read is just left out.
 */
async function drawPost(cv: HTMLCanvasElement, p: Post) {
  const W = 1080, H = p.tall ? 1920 : 1350, pad = 96;
  const [img, icon] = await Promise.all([p.photo ? loadImage(p.photo) : null, p.icon ? loadImage(p.icon).catch(() => null) : null]);
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const tone = brandTone(p.color), bold = p.look === "bold";
  const off = document.createElement("canvas"); off.width = W; off.height = H;
  const c = off.getContext("2d")!;
  const box = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  const cover = (x: number, y: number, w: number, h: number, r = 0) => {
    const k = Math.max(w / img!.naturalWidth, h / img!.naturalHeight), iw = img!.naturalWidth * k, ih = img!.naturalHeight * k;
    c.save(); box(x, y, w, h, r); c.clip(); c.drawImage(img!, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); c.restore();
  };
  // Stories: keep words clear of the phone's own buttons at the top and bottom.
  const top = p.tall ? 250 : 96, foot = H - (p.tall ? 270 : 118);
  let room = H * 0.5; // how much height the headline may take
  if (bold) {
    const g = c.createLinearGradient(0, 0, W * 0.6, H);
    g.addColorStop(0, tone["--p-deep"]); g.addColorStop(1, tone["--p-deeper"]);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (img) {
      cover(0, 0, W, H);
      const s = c.createLinearGradient(0, H * 0.3, 0, H);
      s.addColorStop(0, "rgba(8,12,24,0)"); s.addColorStop(0.55, "rgba(8,12,24,.72)"); s.addColorStop(1, "rgba(8,12,24,.9)");
      c.fillStyle = s; c.fillRect(0, 0, W, H);
    } else {
      c.fillStyle = "rgba(255,255,255,.07)";
      c.beginPath(); c.arc(W * 0.92, H * 0.12, 420, 0, 7); c.fill();
      c.beginPath(); c.arc(W * 0.92, H * 0.12, 250, 0, 7); c.fill();
    }
  } else if (p.look === "soft") {
    c.fillStyle = tone["--p-tint"]; c.fillRect(0, 0, W, H);
    if (img) { const h = H * 0.46; cover(pad, top, W - pad * 2, h, 64); room = foot - 110 - (top + h) - 130; }
    else {
      // Two arches, like a doorway with light behind it.
      const arch = (x: number, y: number, w: number, h: number, a: string, b: string) => { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.beginPath(); c.roundRect(x, y, w, h, [w / 2, w / 2, 0, 0]); c.fill(); };
      const base = top + H * 0.4, big = H * 0.29;
      arch(W - pad - big, base - H * 0.4, big, H * 0.4, "#ffffff", tone["--p-soft"]);
      arch(W - pad - big * 1.42, base - H * 0.25, big * 0.72, H * 0.25, tone["--p-card"], tone["--p-tint"]);
      room = foot - 110 - (top + H * 0.4) - 130;
    }
  } else {
    c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
    if (img) { cover(0, 0, W, H * 0.54); room = foot - 110 - H * 0.54 - 130; }
    else { c.fillStyle = tone["--p-card"]; c.fillRect(pad, top, 132, 16); }
  }
  const words = bold ? "#fff" : "#171B26", small = bold ? "rgba(255,255,255,.82)" : tone["--p-ink"];
  // The biggest headline that fits: five lines at most, inside the room this look leaves.
  let size = 148, lines: string[] = [];
  for (; size > 44; size -= 6) {
    c.font = `700 ${size}px ${font}`; lines = wrap(c, p.headline, W - pad * 2);
    if (lines.length <= 5 && lines.length * size * 1.06 <= room && lines.every((l) => c.measureText(l).width <= W - pad * 2)) break;
  }
  const lh = size * 1.06;
  let y = p.look === "clean" && !img ? top + 190 + size : foot - 110 - lh * (lines.length - 1);
  c.fillStyle = small; c.font = `600 ${bold ? 58 : 50}px ${font}`; c.fillText(p.kicker, pad, y - size - 16);
  c.fillStyle = words; c.font = `700 ${size}px ${font}`;
  for (const l of lines) { c.fillText(l, pad, y); y += lh; }
  c.fillStyle = bold ? "rgba(255,255,255,.35)" : "rgba(23,27,38,.14)"; c.fillRect(pad, foot - 58, W - pad * 2, 2);
  const mark = icon ? 74 : 0;
  if (icon) { c.save(); box(pad, foot - 34, mark, mark, 18); c.clip(); c.fillStyle = "#fff"; c.fillRect(pad, foot - 34, mark, mark); const k = Math.min(mark / icon.naturalWidth, mark / icon.naturalHeight), iw = icon.naturalWidth * k, ih = icon.naturalHeight * k; c.drawImage(icon, pad + (mark - iw) / 2, foot - 34 + (mark - ih) / 2, iw, ih); c.restore(); }
  c.fillStyle = words; c.font = `600 46px ${font}`;
  const nameX = pad + (mark ? mark + 24 : 0);
  let name = p.headline === p.clinic ? "Book in our app" : p.clinic; while (name.length > 4 && c.measureText(name).width > W - pad - nameX) name = `${name.slice(0, -2).trimEnd()}…`;
  c.fillText(name, nameX, foot + 19);
  cv.width = W; cv.height = H; cv.getContext("2d")!.drawImage(off, 0, 0);
}

export function PostMaker({ idea, clinic, brand, canAskTeam, pool, onAskTeam, say, onClose }: {
  idea: ContentIdea; clinic: { id: string; slug: string; name: string; primary: string; demo: boolean; iconUrl?: string | null }; brand: Brand;
  /** Managers with the content pool: the shot list can go to the team. */
  canAskTeam: boolean; pool: boolean;
  onAskTeam: () => Promise<void>; say: (t: string) => void; onClose: () => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  const [captions, setCaptions] = useState(idea.captions);
  const [at, setAt] = useState(0);
  const [text, setText] = useState(idea.captions[0]);
  const [look, setLook] = useState<Look>(brand.look);
  const [tall, setTall] = useState(idea.format !== "Photo");
  const [headline, setHeadline] = useState(idea.headline);
  const color = brand.color ?? clinic.primary;
  const [photos, setPhotos] = useState<Photo[]>(idea.image_url ? [{ id: "menu", url: idea.image_url, from: "menu" }] : []);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [cleared, setCleared] = useState(false);
  const [busy, setBusy] = useState<"draw" | "write" | "ask" | null>("draw");
  const [asked, setAsked] = useState(false);
  const [line, setLine] = useState("");
  const state = useAtlasState(line, busy === "draw" || busy === "write");

  useEffect(() => {
    if (!pool) return;
    let on = true;
    (clinic.demo ? demoPoolApi() : livePoolApi(clinic.id)).list().then((rows: PoolAsset[]) => {
      if (!on) return;
      const ok = rows.filter((a) => a.kind === "photo" && a.url && a.promo_ok && a.people !== "patient" && a.status !== "held" && a.status !== "failed")
        .sort((a, b) => Number(b.treatment_id === idea.treatment_id) - Number(a.treatment_id === idea.treatment_id)).slice(0, 6);
      setPhotos((p) => [...p, ...ok.map((a): Photo => ({ id: a.id, url: a.url!, from: "pool" }))]);
    }).catch(() => {});
    return () => { on = false; };
  }, [pool, clinic.demo, clinic.id, idea.treatment_id]);

  useEffect(() => {
    let on = true;
    setBusy("draw");
    // A beat of thinking, so the picture and his "here it is" arrive together.
    const beat = new Promise((r) => setTimeout(r, drawn.current ? 220 : 650));
    // Wait out the beat first, so typing a headline doesn't redraw on every letter.
    beat.then(() => (on ? drawPost(cv.current!, { kicker: idea.kicker, headline: headline.trim() || idea.headline, tall, clinic: clinic.name, color, look, photo: photo?.url ?? null, icon: clinic.iconUrl ?? null }) : undefined))
      .then(() => { if (on) { drawn.current = true; setLine(photo ? "Here it is with your photo." : "Here's your picture and caption. Change anything you like."); setBusy(null); } })
      .catch(() => { if (!on) return; if (photo) { setPhotos((l) => l.filter((x) => x.id !== photo.id)); setPhoto(null); say("That photo can't be used in a picture. I took it off the list."); } else { setBusy(null); say("The picture couldn't be drawn on this device."); } });
    return () => { on = false; };
  }, [idea, clinic.name, clinic.iconUrl, color, look, tall, headline, photo, say]);

  const another = useCallback(async () => {
    const show = (list: string[], i: number, words: string) => { setAt(i); setText(list[i]); setLine(words); };
    if (at + 1 < captions.length) { show(captions, at + 1, "How about this one?"); return; }
    if (clinic.demo) { show(captions, 0, "Back to my first one."); return; }
    setBusy("write");
    try {
      const res = await fetch(`/api/${clinic.slug}/desk/atlas-write`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subject: idea.title, caption: captions[0], tone: brand.tone, avoid: brand.avoid }) });
      const j = (await res.json().catch(() => ({}))) as { versions?: string[]; error?: string };
      const fresh = (j.versions ?? []).filter((v) => !captions.includes(v) && !avoided(v, brand.avoid));
      if (!res.ok || !fresh.length) throw new Error(j.error);
      const next = [...captions, ...fresh]; setCaptions(next); show(next, captions.length, "Here's a new one.");
    } catch { show(captions, 0, "I couldn't write a new one just now, so here's my first again."); }
    setBusy(null);
  }, [at, captions, clinic.demo, clinic.slug, idea.title, brand.tone, brand.avoid]);

  async function copy() {
    try { await navigator.clipboard.writeText(text); say("Caption copied"); } catch { say("Couldn't copy. Select the text and copy it."); }
  }
  async function save() {
    const blob = await new Promise<Blob | null>((r) => { try { cv.current!.toBlob(r, "image/png"); } catch { r(null); } });
    if (!blob) { say("That photo can't be saved in a picture. Try without it."); return; }
    const file = new File([blob], `${clinic.slug}-${idea.format.toLowerCase()}.png`, { type: "image/png" });
    if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => {}); // closing the share sheet isn't an error
      return;
    }
    if (/AtlasTeam\//.test(navigator.userAgent)) { say("Saving pictures doesn't work in the app yet. Open your front desk in the phone's browser."); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say("Picture saved");
  }

  const words = `${headline}\n${text}`;
  const flag = claimIn(words), never = avoided(words, brand.avoid);
  const needsOk = photo?.from === "menu" && !cleared;
  return (
    <Modal title={idea.title} onClose={onClose} wide>
      <div className="mb-4 flex items-center gap-3">
        <AtlasHead size={56} state={state} className="mx-1" />
        <p aria-live="polite" className="text-[14px] text-sub">{busy === "draw" ? "Making your picture…" : busy === "write" ? "Writing another one…" : line}</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-[210px_1fr]">
        <div>
          <canvas ref={cv} role="img" aria-label={`Picture: ${idea.kicker} ${headline}`} className={`mx-auto w-full max-w-[210px] rounded-[16px] bg-page transition-opacity ${tall ? "aspect-[9/16]" : "aspect-[4/5]"} ${busy === "draw" ? "opacity-60" : ""}`} />
          <Pick label="Look" value={look} options={Object.entries(LOOKS) as [Look, string][]} onPick={setLook} />
          <Pick label="Size" value={tall ? "tall" : "post"} options={[["post", "Post"], ["tall", "Story"]]} onPick={(v) => setTall(v === "tall")} />
          {photos.length > 0 && (
            <div role="radiogroup" aria-label="Photo" className="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" role="radio" aria-checked={!photo} onClick={() => setPhoto(null)} className={`grid h-11 w-11 place-items-center rounded-[10px] bg-page text-[10.5px] font-semibold leading-tight ring-2 ${photo ? "ring-transparent" : "ring-ink"}`}>None</button>
              {photos.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={photo?.id === p.id} aria-label={p.from === "menu" ? "Photo from your menu" : "Photo from the team's pool"} onClick={() => { setPhoto(p); setCleared(false); }}
                  className={`h-11 w-11 overflow-hidden rounded-[10px] ring-2 ${photo?.id === p.id ? "ring-ink" : "ring-transparent"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-w-0">
          <label className="mb-4 block">
            <span className="mb-1.5 block text-[13px] font-semibold">Words on the picture</span>
            <input value={headline} onChange={(e) => setHeadline(e.target.value.slice(0, 160))} className="h-11 w-full rounded-[14px] bg-page px-3.5 text-[14.5px] outline-none focus:ring-2 focus:ring-ink/80" />
          </label>
          {idea.pillar === "proof" && <p className="-mt-2 mb-4 text-[12.5px] leading-snug text-sub">Use the patient&apos;s exact words, and only with their written OK. Leave out their name and treatment unless they agreed to that too.</p>}
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold">Caption</span>
            <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 900))} rows={6} className="w-full resize-none rounded-[14px] bg-page px-3.5 py-3 text-[14.5px] leading-snug outline-none focus:ring-2 focus:ring-ink/80" />
          </label>
          {flag && <p role="alert" className="mt-1.5 rounded-[10px] bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">&quot;{flag.word}&quot; reads like {flag.why}. I&apos;d leave it out.</p>}
          {never && <p role="alert" className="mt-1.5 rounded-[10px] bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">&quot;{never}&quot; is on your list of words to avoid.</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="h-9 rounded-full bg-page px-4 text-[13px] font-semibold">Copy caption</button>
            <button type="button" onClick={another} disabled={!!busy} className="h-9 rounded-full bg-page px-4 text-[13px] font-semibold disabled:opacity-50">Another version</button>
          </div>
          <p className="mb-1.5 mt-5 text-[13px] font-semibold">{idea.format === "Reel" ? "What to film" : "What to shoot"}</p>
          <ol className="space-y-1.5 text-[13.5px] text-sub">{idea.shots.map((s, i) => <li key={s} className="flex gap-2"><b className="text-ink">{i + 1}.</b>{s}</li>)}</ol>
          {canAskTeam && (
            <button type="button" disabled={asked || busy === "ask"} onClick={async () => { setBusy("ask"); try { await onAskTeam(); setAsked(true); setLine("Done. The shots are on the team's list."); } catch (e) { say((e as Error).message); } setBusy(null); }}
              className="mt-3 h-9 rounded-full bg-tint px-4 text-[13px] font-semibold text-brand disabled:opacity-60">{asked ? "On the team's list" : "Ask the team for these shots"}</button>
          )}
        </div>
      </div>
      {photo?.from === "menu" && (
        <label className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-page px-3.5 py-3 text-[13px]">
          <input type="checkbox" checked={cleared} onChange={(e) => setCleared(e.target.checked)} className="mt-0.5 h-4 w-4 accent-black" />
          We may use this photo, and it shows no patient without their written OK.
        </label>
      )}
      <button type="button" onClick={save} disabled={busy === "draw" || needsOk} className="btn-ink mt-5">Save picture</button>
      <p className="mt-2 text-center text-[12px] text-faint">{idea.format === "Reel" ? "Use it as your Reel cover. " : ""}Atlas never posts for you.</p>
    </Modal>
  );
}

function Pick<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="mx-auto mt-2.5 flex max-w-[210px] gap-1 rounded-[10px] bg-page p-1">
      {options.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onPick(id)} className={`h-8 flex-1 rounded-[8px] text-[12.5px] font-medium ${value === id ? "bg-white text-ink shadow-card" : "text-sub"}`}>{name}</button>)}
    </div>
  );
}
