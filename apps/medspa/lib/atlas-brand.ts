/**
 * CP-330 · The clinic's brand kit, and which kind of post it needs next. No imports: the venues app
 * tests this (Vercel builds that app without the workspace packages). What each tone tells the model is in
 * apps/venues/lib/atlas-write.ts.
 */
export type Stage = "new" | "growing" | "established";
export type Tone = "warm" | "polished" | "playful";
export type Look = "bold" | "soft" | "clean";
export type Pillar = "trust" | "education" | "awareness" | "offers" | "proof";
export type Brand = {
  /** null = Atlas works it out from the number of patients. */
  stage: Stage | null;
  tone: Tone; look: Look;
  /** For posts only; null = the app's own color. */
  color: string | null;
  avoid: string[];
};
export const DEFAULT_BRAND: Brand = { stage: null, tone: "warm", look: "bold", color: null, avoid: [] };

export const STAGES: Record<Stage, string> = { new: "Just opened", growing: "Growing", established: "Established" };
export const TONES: Record<Tone, { label: string; note: string }> = {
  warm: { label: "Warm", note: "Like a friend at the front desk" },
  polished: { label: "Polished", note: "Calm, short, no emoji" },
  playful: { label: "Playful", note: "Light, a little cheeky" },
};
export const LOOKS: Record<Look, string> = { bold: "Bold", soft: "Soft", clean: "Clean" };
export const PILLARS: Record<Pillar, string> = { trust: "Trust", education: "Education", awareness: "Getting known", offers: "Offer", proof: "Kind words" };

const oneOf = <T extends string>(v: unknown, o: Record<T, unknown>, d: T): T => (typeof v === "string" && Object.prototype.hasOwnProperty.call(o, v) ? (v as T) : d);

/** Anything from the database or a form, made safe to use. */
export function cleanBrand(raw: unknown): Brand {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const words = (Array.isArray(r.avoid) ? r.avoid : []).filter((w): w is string => typeof w === "string").map((w) => w.replace(/\s+/g, " ").trim().slice(0, 40)).filter((w) => w.length > 1);
  return {
    stage: typeof r.stage === "string" && Object.prototype.hasOwnProperty.call(STAGES, r.stage) ? (r.stage as Stage) : null,
    tone: oneOf(r.tone, TONES, DEFAULT_BRAND.tone), look: oneOf(r.look, LOOKS, DEFAULT_BRAND.look),
    color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color.toLowerCase() : null,
    avoid: words.filter((w, i) => words.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i).slice(0, 20),
  };
}

/** The first word from the clinic's "never say" list in this text, whole words only. */
export function avoided(text: string, avoid: string[]): string | null {
  const flat = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return avoid.find((w) => { const f = w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); return !!f && flat.includes(` ${f} `); }) ?? null;
}

/** App patients are the only size Atlas can see, so this is a starting guess the owner can change. */
export const stageFrom = (patients: number | null): Stage => (patients === null ? "growing" : patients < 50 ? "new" : patients < 400 ? "growing" : "established");

/** Out of 20 posts. The same mixes as the content studio plan. */
export const MIX: Record<Stage, Record<Pillar, number>> = {
  new: { trust: 7, education: 6, awareness: 4, offers: 3, proof: 0 },
  growing: { trust: 5, education: 6, awareness: 0, offers: 5, proof: 4 },
  established: { trust: 4, education: 5, awareness: 0, offers: 6, proof: 5 },
};
/** The 20-post cycle, spread out evenly (never a run of offers). */
export function cycle(stage: Stage): Pillar[] {
  const mix = Object.entries(MIX[stage]) as [Pillar, number][];
  const owed = new Map<Pillar, number>(mix.map(([p]) => [p, p === "offers" ? -8 : 0])); // offers start late, so the last one never meets the first
  return Array.from({ length: 20 }, () => {
    for (const [p, n] of mix) owed.set(p, owed.get(p)! + n);
    const next = [...owed].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    owed.set(next, owed.get(next)! - 20);
    return next;
  });
}
export const PER_WEEK = 4;
export const POST_DAYS = ["Mon", "Tue", "Thu", "Fri"] as const;
export const pillarsFor = (stage: Stage, week: number): Pillar[] => { const c = cycle(stage); return Array.from({ length: PER_WEEK }, (_, i) => c[(((week * PER_WEEK + i) % 20) + 20) % 20]); };
