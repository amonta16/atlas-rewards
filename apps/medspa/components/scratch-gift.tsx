"use client";
/**
 * ScratchGift — ported from the venue app (CP-212/213): automated offers as a scratch card on Home.
 *
 * Replaces the pop-up reveal for med spas. The front is always the same art
 * (a gift box with a ribbon, drawn in the practice's brand colour); the
 * patient scratches it off with a finger to see the gift, then taps Claim.
 *
 *   kind "member" (welcome / birthday / anniversary / win-back): the gift is
 *     already saved for them; Claim marks it revealed (mark_welcome_gift_revealed)
 *     so it shows up under Rewards → Your gifts with its desk code.
 *   kind "offer" (holiday / dated automated offer, or a one-time offer from Desk → Offers): Claim saves it (save_offer).
 *
 * CP-336, two gifts: the same card lies over two gifts side by side (gift.choices). The patient
 *   picks one and Claim saves it (claim_gift_choice); the database closes the other for good.
 *
 * Scratch progress is remembered on the device so a reload doesn't make
 * them scratch again before claiming. Keyboard / screen-reader users get a
 * "Reveal" button instead of scratching.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@atlas/core/supabase/client";
import { optimizedUrl } from "@atlas/core/img";
import type { MsScratchGift } from "@/lib/gifts";
import { ownOfferArt } from "@/lib/offer-art";
import { occasionGreeting, type GiftOption } from "@/lib/gift-choices";
import { IcCheck, IcNext as IcChevronRight, IcGift } from "./icons";
import { GiftCodeModal } from "./gift-code";
// CP-213: handwriting for the name tag (Dermis-style gift).
import "@fontsource/caveat/600.css";

const CLEAR_AT = 0.45;        // share of the card scratched before it auto-reveals
const BRUSH = 26;             // CSS px radius of the finger

/* ───────────── colour helpers (brand hex → shades) ───────────── */
function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n) || full.length !== 6) return [38, 92, 110];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(hex: string, toward: [number, number, number], amt: number) {
  const c = rgb(hex);
  const m = c.map((v, i) => Math.round(v + (toward[i] - v) * amt));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}
const W: [number, number, number] = [255, 255, 255];
const K: [number, number, number] = [0, 0, 0];

/**
 * The fixed front (CP-213, Dermis style): a parcel wrapped in kraft paper,
 * one ribbon across and one down, in the practice's brand colour with light
 * candy stripes, a bow where they cross. The patient's name tag is drawn on
 * the canvas afterwards (needs the page's fonts). SVG, 600×360.
 */
export function giftFrontSvg(primary: string) {
  const rib = mix(primary, K, 0.04), ribDark = mix(primary, K, 0.3), stripe = mix(primary, W, 0.42), knot = mix(primary, K, 0.42);
  const stripes = (x0: number, y0: number, w: number, h: number, vertical: boolean) => {
    let out = "";
    for (let i = -h; i < w + h; i += 64) {
      out += vertical
        ? `<path d="M${x0} ${y0 + i} l${w} ${-w * 0.9} v22 l${-w} ${w * 0.9} Z" fill="${stripe}" opacity=".85"/>`
        : `<path d="M${x0 + i} ${y0 + h} l${h * 0.9} ${-h} h22 l${-h * 0.9} ${h} Z" fill="${stripe}" opacity=".85"/>`;
    }
    return out;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" width="600" height="360">
  <defs>
    <linearGradient id="kraft" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#eec497"/><stop offset=".5" stop-color="#e6b585"/><stop offset="1" stop-color="#d9a06d"/>
    </linearGradient>
    <radialGradient id="sheen" cx=".35" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <pattern id="fiber" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
      <path d="M0 4.5h9" stroke="#8a5a2b" stroke-width=".6" opacity=".08"/><circle cx="2" cy="2" r=".7" fill="#7a4a20" opacity=".08"/>
    </pattern>
    <clipPath id="hband"><rect x="0" y="150" width="600" height="38"/></clipPath>
    <clipPath id="vband"><rect x="291" y="0" width="38" height="360"/></clipPath>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#5a3412" flood-opacity=".28"/></filter>
  </defs>
  <rect width="600" height="360" fill="url(#kraft)"/>
  <rect width="600" height="360" fill="url(#fiber)"/>
  <rect width="600" height="360" fill="url(#sheen)"/>
  <!-- ribbon across -->
  <g filter="url(#sh)"><rect x="0" y="150" width="600" height="38" fill="${rib}"/></g>
  <g clip-path="url(#hband)">${stripes(0, 150, 600, 38, false)}</g>
  <!-- ribbon down -->
  <g filter="url(#sh)"><rect x="291" y="0" width="38" height="360" fill="${rib}"/></g>
  <g clip-path="url(#vband)">${stripes(291, 0, 38, 360, true)}</g>
  <!-- bow -->
  <g filter="url(#sh)" transform="translate(0 32)">
    <path d="M310 137 C 268 92, 222 70, 214 98 C 206 126, 262 146, 310 137 Z" fill="none" stroke="${rib}" stroke-width="15" stroke-linejoin="round"/>
    <path d="M310 137 C 352 92, 398 70, 406 98 C 414 126, 358 146, 310 137 Z" fill="none" stroke="${rib}" stroke-width="15" stroke-linejoin="round"/>
    <path d="M296 146 C 286 180, 266 206, 240 230 L 254 246 L 262 232 L 270 240 C 292 214, 306 186, 312 150 Z" fill="${rib}"/>
    <path d="M308 150 C 316 188, 336 216, 362 246 L 370 236 L 376 250 L 392 240 C 366 214, 346 186, 326 146 Z" fill="${rib}"/>
    <path d="M296 146 C 290 170, 280 190, 268 206 L 276 212 C 290 192, 300 172, 306 150 Z M326 146 C 334 172, 344 192, 356 208 L 348 214 C 336 196, 326 174, 316 150 Z" fill="${stripe}" opacity=".7"/>
    <path d="M300 112 C 306 106, 314 106, 320 112 L 334 128 L 322 160 L 298 160 L 286 128 Z" fill="${knot}"/>
    <ellipse cx="310" cy="136" rx="20" ry="18" fill="${rib}"/>
    <ellipse cx="303" cy="129" rx="6" ry="4" fill="${stripe}" opacity=".9"/>
  </g>
</svg>`;
}

/** Draws the patient's name tag (bottom-left, tilted) onto the front. */
export function drawNameTag(ctx: CanvasRenderingContext2D, w: number, h: number, name: string) {
  const tagW = Math.min(w * 0.4, 220), tagH = Math.max(46, h * 0.2);
  ctx.save();
  ctx.translate(w * 0.06 + tagW / 2, h * 0.76);
  ctx.rotate((12 * Math.PI) / 180);
  ctx.shadowColor = "rgba(70,40,15,.28)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(-tagW / 2, -tagH / 2, tagW, tagH, 5); else ctx.rect(-tagW / 2, -tagH / 2, tagW, tagH);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#2a1418";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  let size = Math.round(tagH * 0.66);
  const font = (s: number) => `600 ${s}px 'Caveat','Bradley Hand','Segoe Print','Chalkboard SE',cursive`;
  ctx.font = font(size);
  while (size > 12 && ctx.measureText(name).width > tagW - 22) { size -= 1; ctx.font = font(size); }
  ctx.fillText(name, 0, 2);
  ctx.restore();
}

/** "Your gift: Signature facial" / "20% off" / "+250 points" … */
export function giftValueLine(g: Pick<MsScratchGift, "discountType" | "discountValue" | "rewardName" | "description">, pointsLabel = "points") {
  const v = g.discountValue ?? 0;
  switch (g.discountType) {
    case "reward": return g.rewardName ?? "A treat on us";
    case "points_bonus": return v > 0 ? `+${v.toLocaleString("en-US")} ${pointsLabel}` : "Bonus points"; // fixed locale: same on server and browser
    case "percent": return v > 0 ? `${v}% off your next visit` : "A little something";
    case "flat_cents": return v > 0 ? `$${(v / 100).toFixed(v % 100 ? 2 : 0)} off your next visit` : "A little something";
    default: return g.rewardName ?? "A little something for you";
  }
}

/**
 * "Claim by Nov 17". The server and the first browser render must print the same text, or React
 * throws a hydration error (#418/#423/#425) and re-renders the whole page: with the viewer's own
 * locale and time zone, "Nov 18" (server, UTC) ≠ "Nov 17" (browser, Pacific) every US evening.
 * So the first render uses a fixed locale and zone (US Pacific, where the clinics are), and once
 * mounted it switches to the viewer's zone, which usually prints the same date anyway.
 */
const FIRST_RENDER_TZ = "America/Los_Angeles";
function expiresLabel(iso: string | null, viewerZone: boolean) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `Claim by ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(viewerZone ? {} : { timeZone: FIRST_RENDER_TZ }) })}`;
}

function storeKey(g: MsScratchGift) { return `ms-scratched-${g.savedId ?? g.offerId}`; }
function wasScratched(g: MsScratchGift) { try { return window.localStorage.getItem(storeKey(g)) === "1"; } catch { return false; } }
function rememberScratched(g: MsScratchGift) { try { window.localStorage.setItem(storeKey(g), "1"); } catch { /* private mode */ } }

type Phase = "covered" | "revealed" | "claiming" | "claimed";

/**
 * Home's gift slot. After a claim the page refreshes without the gift, which is right for one gift.
 * With two, the claimed card stays until the patient leaves Home, so they see which one they kept.
 */
export function HomeGift({ gift, ...rest }: Omit<React.ComponentProps<typeof ScratchGift>, "gift" | "onClaimed"> & { gift: MsScratchGift | null }) {
  const [kept, setKept] = useState<MsScratchGift | null>(null);
  const shown = kept ?? gift;
  if (!shown) return null;
  return <ScratchGift key={shown.savedId ?? shown.offerId} gift={shown} {...rest} onClaimed={shown.choices ? () => setKept(shown) : undefined} />;
}

export function ScratchGift({ gift, slug, primary, pointsLabel, fullName, firstName, clinicName, onClaimed, demo: demoProp = false }: {
  gift: MsScratchGift; slug: string; primary: string; pointsLabel: string;
  /** CP-279: names who sent the voice note ("A voice note from Glow Aesthetics"). */
  clinicName?: string;
  /** CP-213: written on the gift tag, like Dermis. */
  fullName?: string;
  /** CP-336: "Sofia, happy birthday!" over two gifts. */
  firstName?: string | null;
  onClaimed?: () => void;
  /** Builder preview / harness: never touches the server. */
  demo?: boolean;
}) {
  const demo = demoProp || gift.kind === "demo";
  const tagName = (fullName ?? "").trim() || "For you";
  const base = `/${slug}`;
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const moves = useRef(0);
  const [phase, setPhase] = useState<Phase>("covered");
  const [started, setStarted] = useState(false);
  // Read by the ResizeObserver below. A ref, not `started` in the effect's deps: the first touch
  // would re-run the effect, and paint() resizes (clears) the canvas and repaints only after the
  // art loads, so the wrap blinked blank and the first stroke was painted over.
  const startedRef = useRef(false);
  // The wrapping fades and lifts off after the reveal instead of vanishing in one frame; then it unmounts.
  const [wrapGone, setWrapGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(gift.savedId);
  const [showCode, setShowCode] = useState(false);
  const choices = gift.choices ?? null;
  const [pick, setPick] = useState<GiftOption["key"] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const picked = choices?.gifts.find((g) => g.key === pick) ?? null;
  const isPoints = !choices && gift.discountType === "points_bonus";
  const value = giftValueLine(gift, pointsLabel);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const exp = expiresLabel(gift.expiresAt, mounted);
  const occasionArt = ownOfferArt(gift.imageUrl);

  // Already scratched on this phone earlier → skip straight to Claim.
  // Demo / example gifts start covered on every load (CP-213).
  useEffect(() => { if (!demo && wasScratched(gift)) { setPhase("revealed"); setWrapGone(true); } }, [gift, demo]);

  // Paint the front once the card has a size.
  const paint = useCallback(() => {
    const c = canvas.current, w = wrap.current;
    if (!c || !w) return;
    const r = w.getBoundingClientRect();
    if (r.width < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    c.style.width = `${r.width}px`; c.style.height = `${r.height}px`;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const img = new Image();
    img.onload = async () => {
      // The tag's handwriting font must be ready before it is painted.
      try { await document.fonts?.load("600 30px Caveat"); } catch { /* falls back to cursive */ }
      ctx.globalCompositeOperation = "source-over";
      // cover-fit the art (the 600×360 parcel, or a 1000×600 occasion card)
      const iw = img.naturalWidth || 600, ih = img.naturalHeight || 360;
      const s = Math.max(r.width / iw, r.height / ih);
      const dw = iw * s, dh = ih * s;
      ctx.drawImage(img, (r.width - dw) / 2, (r.height - dh) / 2, dw, dh);
      drawNameTag(ctx, r.width, r.height, tagName);
    };
    // CP-262: an occasion's ready-made card wraps the gift (birthday cake, pumpkins …); anything else gets the parcel.
    // Same-origin path, because clearedShare() reads the canvas back.
    img.onerror = () => { img.onerror = null; img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(giftFrontSvg(primary))}`; };
    img.src = occasionArt ?? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(giftFrontSvg(primary))}`;
  }, [primary, tagName, occasionArt]);

  useEffect(() => {
    if (phase !== "covered") return;
    paint();
    const w = wrap.current;
    if (!w || typeof ResizeObserver === "undefined") return;
    let first = true;
    const ro = new ResizeObserver(() => { if (first) { first = false; return; } if (!startedRef.current) paint(); });
    ro.observe(w);
    return () => ro.disconnect();
  }, [phase, paint]);

  const reveal = useCallback(() => {
    if (!demo) rememberScratched(gift);
    setPhase("revealed");
    import("canvas-confetti").then(({ default: confetti }) => {
      const r = wrap.current?.getBoundingClientRect();
      const y = r ? (r.top + r.height / 2) / window.innerHeight : 0.4;
      confetti({ particleCount: 90, spread: 75, startVelocity: 32, origin: { x: 0.5, y }, colors: [primary, "#ffffff", mix(primary, W, 0.5)], disableForReducedMotion: true });
    }).catch(() => {});
  }, [gift, primary, demo]);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function scratchTo(p: { x: number; y: number }) {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = BRUSH * 2;
    ctx.beginPath();
    const from = last.current ?? p;
    ctx.moveTo(from.x, from.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, BRUSH, 0, Math.PI * 2); ctx.fill();
    last.current = p;
    if (++moves.current % 6 === 0 && clearedShare() >= CLEAR_AT) { drawing.current = false; reveal(); }
  }
  function clearedShare() {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return 0;
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    let clear = 0, n = 0;
    for (let i = 3; i < data.length; i += 4 * 24) { n++; if (data[i] < 40) clear++; }
    return n ? clear / n : 0;
  }

  async function claim() {
    if (choices && !pick) return;
    if (demo) { setPhase("claimed"); setShowCode(true); return; }
    setPhase("claiming"); setError(null);
    const supabase = createClient();
    try {
      if (choices) {
        const { data, error: e } = await supabase.rpc("claim_gift_choice", { p_offer_id: gift.offerId, p_choice: pick });
        if (e) throw e;
        const r = data as { saved_id: string; choice: GiftOption["key"]; label: string; already: boolean };
        setSavedId(r.saved_id);
        // Another phone, or a second tap, got there first: show the gift that was really kept.
        if (r.already && r.choice !== pick) setNote(`You already picked ${r.label}, so that's the one we saved.`);
        setPick(r.choice);
        onClaimed?.();
      } else if (gift.kind === "member" && gift.savedId) {
        const { error: e } = await supabase.rpc("mark_welcome_gift_revealed", { p_saved_id: gift.savedId });
        if (e) throw e;
      } else {
        const { data, error: e } = await supabase.rpc("save_offer", { p_offer_id: gift.offerId });
        if (e) throw e;
        if (typeof data === "string") setSavedId(data);
      }
      setPhase("claimed");
      router.refresh();
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? "";
      setError(/expired|no longer active/i.test(msg) ? "This gift has expired." : "Couldn't claim that just now. Try again.");
      setPhase("revealed");
    }
  }

  const covered = phase === "covered";
  return (
    <section id="gifts" className="scroll-mt-20 px-5 pt-8">
      {choices ? (
        <div className="text-center">
          <h2 className="text-[23px] font-semibold leading-tight tracking-[-0.015em]" style={{ color: "var(--ms-ink)" }}>{phase === "claimed" ? "It's yours!" : occasionGreeting(choices, firstName)}</h2>
          <p className="mt-1 text-[15px]" style={{ color: "var(--ms-sub)" }}>{phase === "claimed" ? `You kept ${picked?.label ?? "your gift"}` : "We picked two gifts for you"}</p>
          {gift.expiresIn && phase !== "claimed" && (
            <p className="mt-5 flex items-center gap-2 text-[14px]" style={{ color: "var(--ms-ink)" }}><span aria-hidden className="h-2 w-2 rounded-full bg-[#D92D20]" />{gift.expiresIn}</p>
          )}
        </div>
      ) : <div className="flex items-baseline justify-between">
        <h2 className="text-[26px] font-semibold tracking-[-0.015em]" style={{ color: "var(--ms-ink)" }}>
          {phase === "claimed" ? "Gift claimed" : "A gift for you"}
        </h2>
        {exp && phase !== "claimed" && <span className="text-[14px]" style={{ color: "var(--ms-sub)" }}>{exp}</span>}
      </div>}

      <div ref={wrap} className={`relative w-full select-none ${choices
        ? `mt-2.5 rounded-[18px] ${wrapGone ? "" : "overflow-hidden"}`
        : "mt-4 aspect-[2/1] overflow-hidden rounded-[22px] bg-white ring-1 ring-[var(--ms-line)] shadow-[0_18px_40px_-26px_rgba(23,28,45,.55)]"}`}>
        {choices && <TwoGifts gifts={choices.gifts} pick={pick} phase={phase} onPick={setPick} />}
        {/* Underneath: the gift */}
        {!choices && <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center transition-transform duration-500 ease-[cubic-bezier(.2,.9,.3,1.2)] motion-reduce:transition-none"
          style={covered ? { transform: "scale(.94)" } : undefined} aria-hidden={covered}>
          {gift.imageUrl && !occasionArt ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={optimizedUrl(gift.imageUrl, 240)} alt="" className="h-11 w-11 rounded-xl object-cover ring-1 ring-black/5" />
          ) : (
            <span className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: "color-mix(in srgb, var(--p) 12%, #fff)", color: "var(--p)" }}><IcGift className="h-6 w-6" /></span>
          )}
          <div className="mt-2 line-clamp-1 text-[12.5px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--ms-sub)" }}>{gift.title}</div>
          <div className="mt-0.5 line-clamp-2 text-[23px] font-semibold leading-tight tracking-[-0.02em]" style={{ color: "var(--p)" }}>{value}</div>
          {gift.description && gift.discountType !== "none" && (
            <p className="mt-1 line-clamp-2 max-w-[34ch] text-[13.5px] leading-snug" style={{ color: "var(--ms-sub)" }}>{gift.description}</p>
          )}
          {gift.description && gift.discountType === "none" && !gift.rewardName && (
            <p className="mt-1 line-clamp-2 max-w-[34ch] text-[14px] leading-snug" style={{ color: "var(--ms-ink)" }}>{gift.description}</p>
          )}
        </div>}

        {/* On top: the scratch-off front */}
        {!wrapGone && (
          <canvas
            ref={canvas}
            role="img"
            aria-label={`Gift wrapped for ${tagName}. Scratch to unwrap.`}
            className={`absolute inset-0 h-full w-full cursor-grab touch-none transition-[opacity,transform] duration-[450ms] ease-out motion-reduce:transition-none ${covered ? "" : "pointer-events-none scale-[1.06] opacity-0"}`}
            onTransitionEnd={(e) => { if (!covered && e.propertyName === "opacity") setWrapGone(true); }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; last.current = null; startedRef.current = true; setStarted(true); scratchTo(point(e)); }}
            onPointerMove={(e) => { if (drawing.current) scratchTo(point(e)); }}
            onPointerUp={() => { drawing.current = false; last.current = null; if (clearedShare() >= CLEAR_AT) reveal(); }}
            onPointerCancel={() => { drawing.current = false; last.current = null; }}
          />
        )}
        {/* Dermis-style tooltip; fades once they start scratching. */}
        {covered && (
          <span aria-hidden className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#262b3d] px-3.5 py-2 text-[14px] font-medium text-white shadow-lg transition-opacity duration-300 after:absolute after:left-1/2 after:top-full after:-translate-x-1/2 after:border-[6px] after:border-transparent after:border-t-[#262b3d]"
            style={{ opacity: started ? 0 : 1 }}>
            Scratch to unwrap
          </span>
        )}
      </div>

      {/* CP-279: the clinic's voice note as a message player under the card, before and after the reveal. */}
      {gift.voiceUrl && phase !== "claimed" && <VoiceNote url={gift.voiceUrl} from={clinicName ?? null} primary={primary} />}

      {covered && (
        <button type="button" onClick={reveal} className="sr-only focus:not-sr-only focus:mt-3 focus:block focus:text-[15px] focus:underline" style={{ color: "var(--p)" }}>
          {choices ? "Reveal both gifts without scratching" : "Reveal without scratching"}
        </button>
      )}

      {(phase === "revealed" || phase === "claiming") && (
        <div className="mt-4" style={{ animation: "ms-pop .45s cubic-bezier(.2,.9,.3,1.2) both" }}>
          <button type="button" onClick={claim} disabled={phase === "claiming" || (!!choices && !pick)}
            className="flex h-[54px] w-full items-center justify-center rounded-full text-[17px] font-semibold text-white transition active:scale-[.99] disabled:opacity-70"
            style={{ background: "var(--p)" }}>
            {phase === "claiming" ? "Claiming…" : choices ? (picked ? `Keep ${picked.label}` : "Pick the gift you want") : isPoints ? "Add to my points" : "Claim my gift"}
          </button>
          {error && <p className="mt-2 text-center text-[14px]" style={{ color: "#c0392b" }}>{error}</p>}
        </div>
      )}

      {note && <p role="status" className="mt-3 text-center text-[14px]" style={{ color: "var(--ms-ink)" }}>{note}</p>}
      {phase === "claimed" && (
        <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-[var(--ms-line)]" style={{ animation: "ms-pop .45s cubic-bezier(.2,.9,.3,1.2) both" }}>
          {demo ? (
            <button type="button" onClick={() => setShowCode(true)} className="flex w-full items-center gap-3 text-left">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold" style={{ color: "var(--ms-ink)" }}>Saved to Rewards</span>
                <span className="block text-[14px]" style={{ color: "var(--ms-sub)" }}>Show the code at the front desk to use it</span>
              </span>
              <span className="flex items-center gap-1 text-[16px] font-medium" style={{ color: "var(--p)" }}>Code <IcChevronRight className="h-4 w-4" /></span>
            </button>
          ) : isPoints ? (
            <p className="text-[16px]" style={{ color: "var(--ms-ink)" }}>{value} are in your balance. Enjoy!</p>
          ) : (
            <Link href={savedId ? `${base}/rewards?gift=${savedId}` : `${base}/rewards`} className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold" style={{ color: "var(--ms-ink)" }}>Saved to Rewards</span>
                <span className="block text-[14px]" style={{ color: "var(--ms-sub)" }}>Show the code at the front desk to use it</span>
              </span>
              <span className="flex items-center gap-1 text-[16px] font-medium" style={{ color: "var(--p)" }}>View <IcChevronRight className="h-4 w-4" /></span>
            </Link>
          )}
        </div>
      )}
      {/* Example gift: show what the desk code looks like (nothing is saved). */}
      {demo && showCode && (
        <GiftCodeModal title={picked?.label ?? gift.rewardName ?? gift.title} code="WELC25X" expiresAt={gift.expiresAt} onClose={() => setShowCode(false)} />
      )}
    </section>
  );
}

/* ───────────── two gifts side by side (CP-336) ───────────── */
function TwoGifts({ gifts, pick, phase, onPick }: { gifts: [GiftOption, GiftOption]; pick: GiftOption["key"] | null; phase: Phase; onPick: (k: GiftOption["key"]) => void }) {
  const covered = phase === "covered", done = phase === "claimed";
  return (
    <div role="group" aria-label="Pick one of two gifts" aria-hidden={covered} className="grid grid-cols-2 gap-3 p-[2px]">
      {gifts.map((g) => {
        const on = pick === g.key;
        return (
          <button key={g.key} type="button" aria-pressed={on} disabled={phase !== "revealed"} onClick={() => onPick(g.key)}
            className={`relative flex flex-col overflow-hidden rounded-[16px] bg-white text-left ring-1 transition duration-200 active:scale-[.985] motion-reduce:transition-none ${on ? "" : "ring-[var(--ms-line)]"} ${done && !on ? "opacity-45 grayscale" : ""}`}
            style={on ? { boxShadow: "0 0 0 2px var(--p)" } : undefined}>
            <span className="relative block aspect-square w-full bg-[var(--p-tint)]">
              {g.imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={optimizedUrl(g.imageUrl, 400)} alt="" className="h-full w-full object-cover" />
                : <span className="grid h-full place-items-center" style={{ color: "var(--p)" }}><IcGift className="h-9 w-9" /></span>}
              {on && <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-white shadow" style={{ background: "var(--p)", animation: "ms-pop .3s cubic-bezier(.2,.9,.3,1.2) both" }}><IcCheck className="h-4 w-4" strokeWidth={2.6} /></span>}
            </span>
            <span className="block flex-1 px-3 pb-3 pt-2.5">
              <span className="inline-block rounded-full bg-[var(--p-tint)] px-2 py-0.5 text-[11px] font-semibold text-[color:var(--p-ink)]">{done && !on ? "Closed" : g.isReward ? "Reward" : "Treatment"}</span>
              <span className="mt-1.5 line-clamp-2 block text-[14.5px] font-semibold leading-tight" style={{ color: "var(--ms-ink)" }}>{g.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── voice note (CP-279) ───────────── */
const BARS = 34;
const fmtT = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
/** A steady pseudo-waveform from the file's URL: the same bars on every render. */
function bars(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: BARS }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const r = ((h >>> 0) % 1000) / 1000;
    const env = Math.sin(Math.PI * Math.min(1, (i + 1.5) / BARS)) * 0.55 + 0.45;
    return 0.22 + 0.78 * env * (0.35 + 0.65 * r);
  });
}

function VoiceNote({ url, from, primary }: { url: string; from: string | null; primary: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const wave = useRef(bars(url)).current;
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => {}); else a.pause();
  };
  const p = dur ? Math.min(1, t / dur) : 0;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-[0_12px_30px_-24px_rgba(23,28,45,.55)] ring-1 ring-[var(--ms-line)]" style={{ animation: "ms-pop .45s cubic-bezier(.2,.9,.3,1.2) both" }}>
      <audio ref={audio} src={url} preload="metadata"
        onLoadedMetadata={(e) => setDur(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setT(0); }} />
      <button type="button" onClick={toggle} aria-label={playing ? "Pause voice note" : "Play voice note"}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white shadow-[0_6px_14px_-6px_rgba(0,0,0,.45)] transition active:scale-95" style={{ background: primary }}>
        {playing
          ? <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden><rect x="6" y="5" width="4.2" height="14" rx="1.2" /><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" /></svg>
          : <svg viewBox="0 0 24 24" className="ml-0.5 h-[18px] w-[18px]" fill="currentColor" aria-hidden><path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z" /></svg>}
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold leading-tight" style={{ color: "var(--ms-ink)" }}>{from ? `A voice note from ${from}` : "A voice note from the team"}</p>
        <div className="mt-1.5 flex h-[22px] items-center gap-[2.5px]" aria-hidden>
          {wave.map((h, i) => (
            <span key={i} className="w-[3px] flex-1 rounded-full" style={{ height: `${Math.round(h * 100)}%`, background: (i + 0.5) / BARS <= p ? primary : "color-mix(in srgb, var(--ms-sub) 32%, transparent)" }} />
          ))}
        </div>
      </div>
      <span className="w-9 shrink-0 text-right text-[13px] tabular-nums" style={{ color: "var(--ms-sub)" }}>{fmtT(playing || t > 0 ? t : dur)}</span>
    </div>
  );
}
