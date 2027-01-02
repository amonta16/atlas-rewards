/**
 * lib/brand-tone.ts — the clinic's own shades, made from its one brand color.
 *
 * The loyalty card, the membership banner and the reward tiles used fixed colors
 * (beige metal, black sheen, grey), so every spa looked the same. These shades come
 * from the spa's primary, like Dermis: the banner is the brand color a little darker,
 * never black. White text on the dark shades always meets WCAG AA (4.5:1), so a pale
 * brand (light pink, sand) is darkened further until it does.
 */
type Rgb = [number, number, number];

function parse(hex: string): Rgb | null {
  const m = hex.replace("#", "").match(/^([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}
const hex = (c: Rgb) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Darken `c` toward black, starting at `from`, until white text on it reaches `ratio`. */
function deepen(c: Rgb, from: number, ratio: number): Rgb {
  for (let t = from; t < 0.95; t += 0.03) { const d = mix(c, BLACK, t); if (contrast(d, WHITE) >= ratio) return d; }
  return mix(c, BLACK, 0.95);
}

/** Dark lettering on the metal card (CP-351). */
const INK: Rgb = [11, 17, 25];
/** Lighten `c` until the dark lettering on it reaches `ratio`: a black brand becomes silver, a pale one stays as it is. */
function brighten(c: Rgb, ratio: number): Rgb {
  for (let t = 0; t < 1; t += 0.03) { const d = mix(c, WHITE, t); if (contrast(d, INK) >= ratio) return d; }
  return WHITE;
}

export type BrandTone = Record<"--p-metal" | "--p-gleam" | "--p-deep" | "--p-deeper" | "--p-lift" | "--p-card" | "--p-soft" | "--p-tint" | "--p-ink", string>;

export function brandTone(primary: string): BrandTone {
  const p = parse(primary) ?? [30, 91, 216];
  // Banner base: the brand a little darker (Dermis), with room for a lighter sheen band that still holds white text.
  const deep = deepen(p, 0.22, 6.2);
  const lift = mix(deep, WHITE, 0.16);
  // Loyalty card: closer to the brand itself (large white numbers need 3:1, body text sits on the darker end).
  const card = deepen(p, 0, 3.6);
  const metal = brighten(p, 6);
  return {
    "--p-metal": hex(metal),
    "--p-gleam": hex(mix(metal, WHITE, 0.52)),
    "--p-deep": hex(deep),
    "--p-deeper": hex(mix(deep, BLACK, 0.35)),
    "--p-lift": hex(lift),
    "--p-card": hex(card),
    "--p-soft": hex(mix(p, WHITE, 0.93)),
    "--p-tint": hex(mix(p, WHITE, 0.84)),
    // Text on the tints: dark enough for 7:1 on --p-tint.
    "--p-ink": hex(deepen(p, 0.3, 9)),
  };
}
