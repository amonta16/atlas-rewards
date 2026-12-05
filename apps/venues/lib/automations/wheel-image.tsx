/**
 * CP-289 · a picture of the venue's prize wheel, for the Spin from home email
 *
 * Email apps can't run the app's CSS wheel (no conic-gradient, no SVG in Gmail), so the email
 * shows a PNG drawn here with next/og: the same wedges as the app (mystery_wheel_segments, the
 * pool repeated to at least 8 wedges, dark / brand colour alternating), a gold rim and pointer,
 * the venue's logo in the hub, and on each wedge the prize photo + name, or the coin + points.
 *
 * Prize photos and the logo are fetched and re-encoded to small PNGs with sharp first: uploads
 * are often WebP, which the renderer can't draw.
 */
import { ImageResponse } from "next/og";
import sharp from "sharp";

export type WheelImageSlice = { kind: string; label: string | null; points_amount?: number | null; image_url?: string | null };

const GOLD = "#facc15";
const DARK = "#181830";
const SIZE = 720;          // drawn at 2x; the email shows it at 360px
const WHEEL = 620;         // wheel diameter inside the picture
const MIN_SEG = 8, MAX_SEG = 16;

/** Same rule the app uses for wedge labels. */
function shortLabel(name: string): string {
  const clean = (name ?? "").trim();
  return clean.length > 12 ? `${clean.slice(0, 11)}…` : clean || "Prize";
}

async function asPng(url: string | null | undefined, px: number): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const png = await sharp(buf).resize(px, px, { fit: "cover" }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch { return null; }
}

async function asLogo(url: string | null | undefined, px: number): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const png = await sharp(buf).resize(px, px, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } }).flatten({ background: "#ffffff" }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch { return null; }
}

let font: Promise<ArrayBuffer | null> | null = null;
/** Lilita One, the email's display face (Google Fonts serves TTF to a plain user agent). */
function displayFont(): Promise<ArrayBuffer | null> {
  if (!font) {
    font = (async () => {
      try {
        const css = await (await fetch("https://fonts.googleapis.com/css2?family=Lilita+One", { cache: "no-store", headers: { "User-Agent": "Mozilla/4.0" } })).text();
        const src = css.match(/src:\s*url\(([^)]+)\)/)?.[1];
        if (!src) return null;
        const r = await fetch(src, { cache: "no-store" });
        return r.ok ? await r.arrayBuffer() : null;
      } catch { return null; }
    })();
    font.then((f) => { if (!f) font = null; });
  }
  return font;
}

function hex(c: string | null | undefined, fallback: string): string {
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
}

/** A wedge from the centre, from angle a to b (degrees, 0 = straight up, clockwise). */
function wedge(cx: number, r: number, a: number, b: number): string {
  const pt = (deg: number) => {
    const t = ((deg - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(t)).toFixed(2)} ${(cx + r * Math.sin(t)).toFixed(2)}`;
  };
  return `M ${cx} ${cx} L ${pt(a)} A ${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${pt(b)} Z`;
}

export async function renderWheelImage(o: { slices: WheelImageSlice[]; primary?: string | null; logoUrl?: string | null }): Promise<ImageResponse> {
  const primary = hex(o.primary, "#0284c7");
  const pool = o.slices.length ? o.slices : [
    { kind: "points", label: "50", points_amount: 50 }, { kind: "points", label: "100", points_amount: 100 }, { kind: "points", label: "300", points_amount: 300 },
  ];
  const n = Math.max(MIN_SEG, Math.min(MAX_SEG, pool.length));
  const segs = Array.from({ length: n }, (_, i) => pool[i % pool.length]);
  const ang = 360 / n;
  const dense = n > 12 ? 2 : n > 8 ? 1 : 0;
  const photo = dense === 2 ? 56 : dense === 1 ? 70 : 86;

  const [fontData, logo, ...photos] = await Promise.all([
    displayFont(),
    asLogo(o.logoUrl, 220),
    ...pool.map((s) => (s.kind === "points" ? Promise.resolve(null) : asPng(s.image_url, photo * 2))),
  ]);
  const photoOf = (i: number) => photos[i % pool.length];
  const FONT = fontData ? "Lilita" : "sans-serif";

  const r = WHEEL / 2;
  const off = (SIZE - WHEEL) / 2;

  return new ImageResponse(
    (
      <div style={{ width: SIZE, height: SIZE, display: "flex", position: "relative", fontFamily: FONT }}>
        {/* glow */}
        <div style={{ position: "absolute", left: off - 14, top: off - 14, width: WHEEL + 28, height: WHEEL + 28, borderRadius: 9999, background: primary, opacity: 0.35, filter: "blur(18px)", display: "flex" }} />
        {/* wedges + rim */}
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ position: "absolute", left: 0, top: 0 }}>
          {segs.map((_, i) => (
            <path key={i} d={wedge(SIZE / 2, r, i * ang, (i + 1) * ang)} fill={i % 2 ? primary : DARK} />
          ))}
          {segs.map((_, i) => (
            <path key={`l${i}`} d={wedge(SIZE / 2, r, i * ang, i * ang + 0.01)} stroke="rgba(255,255,255,0.18)" strokeWidth={2} fill="none" />
          ))}
          <circle cx={SIZE / 2} cy={SIZE / 2} r={r - 4} fill="none" stroke={GOLD} strokeWidth={12} />
          <circle cx={SIZE / 2} cy={SIZE / 2} r={r - 16} fill="none" stroke="rgba(0,0,0,0.28)" strokeWidth={6} />
          {segs.map((_, i) => {
            const t = ((i * ang - 90) * Math.PI) / 180;
            return <circle key={`b${i}`} cx={SIZE / 2 + (r - 4) * Math.cos(t)} cy={SIZE / 2 + (r - 4) * Math.sin(t)} r={6} fill="#fff7cc" />;
          })}
        </svg>

        {/* wedge labels: each layer is the whole wheel, turned to its wedge; content sits at the top */}
        {segs.map((s, i) => {
          const img = s.kind === "points" ? null : photoOf(i);
          const big = s.kind === "points" ? String(s.points_amount ?? (parseInt(String(s.label), 10) || 0)) : shortLabel(s.label ?? "Reward");
          return (
            <div key={`t${i}`} style={{ position: "absolute", left: off, top: off, width: WHEEL, height: WHEEL, display: "flex", justifyContent: "center", transform: `rotate(${i * ang + ang / 2}deg)` }}>
              <div style={{ marginTop: dense === 2 ? 30 : 36, width: dense === 2 ? 96 : dense === 1 ? 120 : 150, display: "flex", flexDirection: "column", alignItems: "center" }}>
                {s.kind === "points" ? (
                  <div style={{ width: 50, height: 50, borderRadius: 9999, background: GOLD, border: "4px solid #f59e0b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, color: "#7c4a03", boxShadow: "0 3px 6px rgba(0,0,0,0.4)" }}><div style={{ width: 22, height: 22, borderRadius: 9999, border: "3px solid #b45309", display: "flex" }} /></div>
                ) : img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img} width={photo} height={photo} style={{ borderRadius: 9999, border: "4px solid #ffffff", boxShadow: "0 3px 8px rgba(0,0,0,0.45)" }} />
                ) : (
                  <div style={{ width: photo, height: photo, borderRadius: 9999, background: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}><div style={{ width: photo * 0.42, height: photo * 0.42, borderRadius: 6, background: primary, display: "flex" }} /></div>
                )}
                <div style={{ marginTop: 8, color: "#ffffff", fontSize: s.kind === "points" ? (dense === 2 ? 30 : 44) : dense === 2 ? 17 : dense === 1 ? 21 : 25, lineHeight: 1, textAlign: "center", textShadow: "0 2px 4px rgba(0,0,0,0.6)", display: "flex" }}>{big}</div>
                <div style={{ marginTop: 5, color: "rgba(255,255,255,0.8)", fontSize: 13, letterSpacing: 3, display: "flex" }}>{s.kind === "points" ? "POINTS" : "PRIZE"}</div>
              </div>
            </div>
          );
        })}

        {/* hub */}
        <div style={{ position: "absolute", left: SIZE / 2 - 62, top: SIZE / 2 - 62, width: 124, height: 124, borderRadius: 9999, background: "#ffffff", border: `6px solid ${GOLD}`, boxShadow: "0 6px 18px rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} width={96} height={96} style={{ borderRadius: 9999 }} />
            : <div style={{ fontSize: 26, color: primary, display: "flex" }}>SPIN</div>}
        </div>

        {/* pointer */}
        <svg width={70} height={78} viewBox="0 0 70 78" style={{ position: "absolute", left: SIZE / 2 - 35, top: off - 30 }}>
          <path d="M 6 6 L 64 6 L 35 72 Z" fill={GOLD} stroke="#b45309" strokeWidth={5} strokeLinejoin="round" />
        </svg>
      </div>
    ),
    {
      width: SIZE,
      height: SIZE,
      ...(fontData ? { fonts: [{ name: "Lilita", data: fontData, weight: 400 as const, style: "normal" as const }] } : {}),
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
    },
  );
}
