/**
 * Store-safe copy for the example clinic as patients see it (/demo, "Glow Aesthetics").
 *
 * App Review (Apple, Google) opens the example clinic, so its patient app must
 * not show trademarked treatment brands, FDA/efficacy claims or before/after photos.
 * The sales demos (Builder "Load example clinic", the field app's instant demo)
 * keep the real brand names: this runs only in getClinic("demo").
 */

/** Longest phrases first: a later, shorter rule must not split an earlier match. */
const RULES: [RegExp, string][] = [
  // claims
  [/The #1 FDA-approved treatment to soften/g, "A treatment to soften"],
  [/The FDA-approved filler for/g, "A filler for"],
  [/FDA-cleared controlled cooling that eliminates stubborn fat for good\./g, "Controlled cooling that targets stubborn fat."],
  [/Melts fat with radiofrequency and builds 25% more muscle/g, "Targets fat with radiofrequency and builds muscle"],
  [/FDA-(approved|cleared)\s*/gi, ""],
  // brand names with an article in front
  [/an Alma Harmony laser facial/g, "a laser facial"],
  [/a Cutera Xeo session/g, "an IPL photofacial session"],
  [/an Emface session/g, "a facial toning session"],
  [/an Emsculpt NEO session/g, "a muscle sculpting session"],
  // brand names
  [/BOTOX® Cosmetic/g, "wrinkle relaxer"],
  [/BOTOX®|Botox/g, "wrinkle relaxer"],
  [/JUVÉDERM® Ultra \(1 mL\)/g, "lip filler (1 mL)"],
  [/JUVÉDERM®|Juvéderm|Juvederm/g, "dermal filler"],
  [/Restylane Lyft/g, "cheek filler"],
  [/Signature HydraFacial/g, "signature hydrating facial"],
  [/HydraFacials/g, "hydrating facials"],
  [/HydraFacial/g, "hydrating facial"],
  [/Morpheus8/g, "RF microneedling"],
  [/Alma Harmony Laser Facial|Alma Harmony laser facial|Alma Harmony/g, "laser facial"],
  [/Cutera Xeo®?/g, "IPL photofacial"],
  [/Emface®?/g, "facial toning"],
  [/Sofwave™ Skin Tightening|Sofwave™?/g, "ultrasound skin tightening"],
  [/Emsculpt NEO|Emsculpt/g, "muscle sculpting"],
  [/CoolSculpting/g, "fat freezing"],
  [/SkinCeuticals C E Ferulic®?/g, "vitamin C serum"],
  [/Alastin Gentle Cleanser|Alastin Cleanser/g, "gentle cleanser"],
  [/HIFES®?/g, "muscle stimulation"],
  [/[®™]/g, ""],
];

export function storeSafeText(s: string): string {
  let out = s;
  for (const [re, to] of RULES) out = out.replace(re, to);
  if (out === s) return s;
  // A replacement at the start of a name or sentence keeps the capital letter.
  return /^[A-Z]/.test(s) ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}

/** Example photos with a label baked in ("After") or a brand on the bottle, and their plain stand-ins. */
const PHOTOS: Record<string, string> = {
  "/medspa-example/t-juvederm.jpg": "/medspa-example/t-lips-plain.jpg",
  "/medspa-example/t-ce-ferulic.jpg": "/medspa-example/t-hydrafacial.jpg",
  "/medspa-example/t-alastin-cleanser.jpg": "/medspa-example/t-emface.jpg",
};

/** Every string inside (names, descriptions, aftercare, plan perks) made store-safe; photos swapped per PHOTOS. */
export function storeSafeDeep<T>(v: T): T {
  if (typeof v === "string") return (/^(https?:|\/)/.test(v) ? PHOTOS[v] ?? v : storeSafeText(v)) as T;
  if (Array.isArray(v)) return v.map(storeSafeDeep) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, storeSafeDeep(x)])) as T;
  }
  return v;
}
