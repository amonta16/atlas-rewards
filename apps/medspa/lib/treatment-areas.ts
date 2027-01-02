import type { MedspaTreatment } from "./medspa";

/**
 * CP-345 · What a treatment is for: body areas and concerns. Each has a small picture (components/area-art.tsx)
 * that patients tap in the Shop to narrow the menu. The app picks them from the treatment's name;
 * a clinic can choose its own in App Builder → Treatments (MedspaTreatment.areas).
 */
export const AREAS = [
  { id: "face", label: "Face", line: "Treatments for the whole face." },
  { id: "eyes", label: "Eyes", line: "The delicate skin around the eyes." },
  { id: "lips", label: "Lips", line: "Shape, border and fullness." },
  { id: "lines", label: "Fine lines", line: "Forehead lines, frown lines and crow's feet." },
  { id: "volume", label: "Volume", line: "Places that have lost fullness, like the cheeks." },
  { id: "firmness", label: "Firmness", line: "Skin that feels looser than it used to." },
  { id: "collagen", label: "Collagen", line: "The protein that keeps skin springy." },
  { id: "hydration", label: "Glow", line: "Dry, tired or dull-looking skin." },
  { id: "texture", label: "Smoothness", line: "Rough or uneven skin texture." },
  { id: "pores", label: "Pores", line: "Clogged or larger-looking pores." },
  { id: "acne", label: "Breakouts", line: "Acne and congested skin." },
  { id: "scars", label: "Scars", line: "Marks left by acne or injury." },
  { id: "spots", label: "Dark spots", line: "Patches of extra pigment and uneven tone." },
  { id: "sun", label: "Sun damage", line: "Changes from years in the sun." },
  { id: "redness", label: "Redness", line: "Flushing and visible small vessels." },
  { id: "chin", label: "Chin & jaw", line: "The jawline and under the chin." },
  { id: "neck", label: "Neck", line: "The neck and upper chest." },
  { id: "hair", label: "Hair removal", line: "Unwanted hair on the face or body." },
  { id: "fat", label: "Contouring", line: "Areas that diet and exercise don't always reach." },
  { id: "muscle", label: "Muscle tone", line: "Muscle strength and definition." },
  { id: "stomach", label: "Stomach", line: "The belly and waist." },
  { id: "arms", label: "Arms", line: "The upper and lower arms." },
  { id: "underarms", label: "Underarms", line: "The underarm area." },
  { id: "hands", label: "Hands", line: "The backs of the hands." },
  { id: "back", label: "Back", line: "The back and shoulders." },
  { id: "bikini", label: "Bikini area", line: "The bikini line and nearby skin." },
  { id: "legs", label: "Legs", line: "The thighs and lower legs." },
  { id: "feet", label: "Feet", line: "The feet and ankles." },
  { id: "veins", label: "Spider veins", line: "Small visible veins, often on the legs." },
  { id: "lashes", label: "Lashes & brows", line: "Lash and brow services." },
  { id: "wellness", label: "Wellness", line: "IV drips and vitamin shots." },
] as const;
export type Area = (typeof AREAS)[number];
export type AreaId = Area["id"];
const BY_ID = new Map<string, Area>(AREAS.map((a) => [a.id, a]));
export const area = (id: AreaId) => BY_ID.get(id)!;
export const MAX_AREAS = 5;

/** First match wins, so the more specific names come first. */
const RULES: [RegExp, AreaId[]][] = [
  [/consult/, []],
  [/\blash|\bbrow/, ["lashes"]],
  [/intimate/, ["bikini"]],
  [/\bback\b/, ["back", "pores", "acne"]],
  [/hair removal/, ["hair", "underarms", "bikini", "legs"]],
  [/\bwax/, ["hair"]],
  [/\biv\b|drip|myers|\bb-?12\b|vitamin|glutathione|nad\+?|lipo ?mino|\bmicc?\b|wellness/, ["wellness"]],
  [/asclera|sclero|spider vein|vein/, ["veins", "legs"]],
  [/kybella|double chin|submental/, ["chin", "fat"]],
  [/emsculpt|muscle/, ["muscle", "fat", "stomach"]],
  [/coolsculpt|sculpsure|contour|lipo|cavitation|\bfat\b/, ["fat", "stomach"]],
  [/exilis/, ["firmness", "face", "stomach"]],
  [/\blips?\b/, ["lips", "volume"]],
  [/botox|dysport|xeomin|daxxify|jeuveau|letybo|neurotoxin|\btox\b|wrinkle relax/, ["face", "lines"]],
  [/sculptra|radiesse/, ["face", "volume", "collagen"]],
  [/skinvive/, ["face", "hydration", "texture"]],
  [/juv[eé]derm|restylane|belotero|\brha\b|voluma|vollure|revanesse|filler/, ["face", "volume", "lines"]],
  [/morpheus/, ["face", "neck", "firmness", "scars", "texture"]],
  [/micro-?needl|skinpen|rf needl|vampire/, ["face", "collagen", "scars", "texture", "pores"]],
  [/\bprp\b|\bprf\b/, ["face", "collagen"]],
  [/kenalog|cortisone/, ["acne"]],
  [/neo ?clear|acne/, ["face", "acne", "pores"]],
  [/cosmelan|melasma/, ["face", "spots"]],
  [/diamond ?glow/, ["face", "hydration", "pores", "texture"]],
  [/peel/, ["face", "spots", "texture"]],
  [/sofwave|ulthera|thermage|emface|tighten/, ["face", "neck", "firmness", "collagen"]],
  [/co2|resurfac|tixel|fraxel|halo|erbium/, ["face", "lines", "texture", "scars"]],
  [/\bipl\b|\bbbl\b|photofacial|lumecca|moxi|harmony|cutera|age spot|pigment|sun ?damage/, ["face", "sun", "spots", "redness"]],
  [/neo ?skin|laser genesis|rosacea|redness/, ["face", "redness", "texture"]],
  [/anti-?aging/, ["face", "lines", "hydration"]],
  [/extraction/, ["face", "pores", "texture"]],
  [/dermaplan|microderm/, ["face", "texture", "hydration"]],
  [/hydra|facial|glow/, ["face", "hydration", "pores"]],
];
const BY_CATEGORY: Record<string, AreaId[]> = { Injectables: ["face"], Skin: ["face"], Laser: ["face"], Wellness: ["wellness"] };

/** What the name alone says. */
export function guessAreas(t: Pick<MedspaTreatment, "name" | "category">): AreaId[] {
  const n = t.name.toLowerCase();
  return RULES.find(([re]) => re.test(n))?.[1] ?? BY_CATEGORY[t.category] ?? [];
}
/** The clinic's own choice (an empty list counts: no pictures), else the guess. */
export function areasOf(t: Pick<MedspaTreatment, "name" | "category" | "areas">): AreaId[] {
  return Array.isArray(t.areas) ? t.areas.filter((a): a is AreaId => BY_ID.has(a)).slice(0, MAX_AREAS) : guessAreas(t);
}
/** Only the pictures that lead somewhere, in library order. */
export function areasOnMenu(list: Pick<MedspaTreatment, "name" | "category" | "areas">[]): Area[] {
  const used = new Set(list.flatMap(areasOf));
  return AREAS.filter((a) => used.has(a.id));
}

/** The one picture that says most about a treatment: a concern before plain "Face". Null when nothing fits. */
export function mainArea(t: Pick<MedspaTreatment, "name" | "category" | "areas">): AreaId | null {
  const list = areasOf(t);
  return list.find((a) => a !== "face") ?? list[0] ?? null;
}
