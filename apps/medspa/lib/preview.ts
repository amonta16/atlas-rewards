/**
 * lib/preview.ts — CP-232 · instant app previews as clinics.
 *
 * A preview (public.app_previews, built by atlas-engine.app/medspa/app) is
 * shown with the REAL patient app: getClinic("pv-…") turns the row into a
 * Clinic the same way the built-in demo clinic works (id "example", no
 * database writes, checkout/redeem refused). Only the spa's own name, logo,
 * colors, phone and treatments are theirs; photos are our example library.
 *
 * Read through the get_app_preview(slug) RPC only: it returns display columns
 * for ready, unexpired previews and nothing else.
 */
import { cache } from "react";
import { createClient } from "@atlas/core/supabase/server";
import { DEFAULT_MEDSPA_CONFIG, type MedspaConfig, type MedspaTreatment } from "./medspa";
import { buildExampleMedspaConfig, EXAMPLE_IMG, EXAMPLE_REWARDS } from "./example";
import type { MedspaPlan } from "./plans";

export const PREVIEW_SLUG_RE = /^pv-[a-z0-9-]{3,64}$/;

/** CP-323: pitch apps the team builds for door visits (venues /agency/pitch-apps). Same table and look as a preview, none of the funnel. */
export const isTourSlug = (slug: string) => slug.startsWith("pv-tour-");

export type PreviewTreatmentRow = { name: string; category: string; price_cents: number | null; member_price_cents: number | null; description?: string | null; image_url?: string | null };
export type PreviewTeamRow = { name: string; title: string; photo_url: string | null };

export type PreviewRow = {
  slug: string; business_name: string; address: string | null; phone: string | null; website: string | null;
  logo_url: string | null; logo_is_monogram: boolean;
  colors: { primary?: string; secondary?: string; accent?: string; onPrimary?: string } | null;
  treatments: PreviewTreatmentRow[] | null; treatments_are_examples: boolean;
  status: string; area_open: boolean | null; expires_at: string;
  // CP-233 (null/[] on previews built before it)
  hero_url?: string | null; font_family?: string | null; about?: string | null; team?: PreviewTeamRow[] | null;
  // CP-234 (empty on previews built before it)
  priorities?: string[] | null;
};

/** CP-234: the preview page's pitch follows the owner's 2 priorities from the quiz. */
export const PRIORITY_PITCH: Record<string, { line: string; bullet: string }> = {
  recall: { line: "It brings patients back before their treatment wears off.", bullet: "Reminders go out when each patient's Botox, filler or facial is due" },
  memberships: { line: "It sells memberships that bill every month.", bullet: "Memberships patients join and pay for right in the app" },
  slow_days: { line: "It fills your slow days.", bullet: "Offers sent straight to patients' phones when your book is light" },
  reviews: { line: "It turns happy patients into reviews and referrals.", bullet: "Points for every Google review and every friend they refer" },
  packages: { line: "It sells packages and skincare between visits.", bullet: "Packages, skincare and gift cards patients can buy in the app" },
};

export function pitchFor(priorities: string[] | null | undefined): { line: string; bullets: string[] } {
  const picked = (priorities ?? []).filter((p) => PRIORITY_PITCH[p]).slice(0, 2);
  const order = [...picked, ...["recall", "memberships", "reviews"].filter((p) => !picked.includes(p))].slice(0, 3);
  return {
    line: picked.length ? PRIORITY_PITCH[picked[0]].line : "Memberships, rewards and reminders that bring patients back before their treatment wears off.",
    bullets: order.map((p) => PRIORITY_PITCH[p].bullet),
  };
}

/** Only our own storage URLs (https) are used for their photos; anything else falls back. */
export const hostedUrl = (u: unknown): string | null => (typeof u === "string" && /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\//.test(u) ? u : null);

/** Font family names are checked again before they reach a stylesheet URL or CSS. */
export const safeFont = (f: unknown): string | null => (typeof f === "string" && /^[A-Za-z0-9 ]{2,40}$/.test(f) ? f : null);

export function googleFontHref(font: string): string {
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@400;500;600;700&display=swap`;
}

export type PreviewState = "ready" | "building" | "expired" | "failed" | "missing";

/** "ready" | "building" | "expired" | "missing" for the /p/<slug> page. */
export const getPreviewState = cache(async (slug: string): Promise<PreviewState> => {
  if (!PREVIEW_SLUG_RE.test(slug)) return "missing";
  try {
    const { data, error } = await createClient().rpc("app_preview_state", { p_slug: slug });
    if (error) throw error;
    const s = typeof data === "string" ? data : null;
    return s === "ready" || s === "building" || s === "expired" || s === "failed" ? s : "missing";
  } catch (e) {
    console.error("[preview] state lookup failed", e);
    throw e;
  }
});

export const getPreviewRow = cache(async (slug: string): Promise<PreviewRow | null> => {
  if (!PREVIEW_SLUG_RE.test(slug)) return null;
  const { data, error } = await createClient().rpc("get_app_preview", { p_slug: slug });
  if (error) throw new Error(`preview lookup failed: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as PreviewRow | null;
  return row ?? null;
});

const HEX = /^#[0-9a-f]{6}$/i;

/** Two letters for the monogram ("Glow Aesthetics" → "GA"). Letters and digits only. */
export function initialsOf(name: string): string {
  const words = name.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w && !/^(the|and|of|med|medical|spa|llc|inc|co)$/i.test(w));
  const s = (words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)).toUpperCase();
  return s.replace(/[^A-Z0-9]/g, "").slice(0, 2) || "A";
}

/** A monogram logo as an SVG data URI. Only [A-Z0-9] and a validated hex color go in. */
export function monogramDataUri(name: string, color: string): string {
  const c = HEX.test(color) ? color : "#4A3F38";
  const letters = initialsOf(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="96" viewBox="0 0 240 96"><circle cx="48" cy="48" r="44" fill="${c}"/><text x="48" y="61" text-anchor="middle" font-family="Georgia,serif" font-size="38" font-weight="600" fill="#fff" letter-spacing="1">${letters}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Our example photo that best fits a treatment name/category. */
export function exampleImageFor(name: string, category: string): string {
  const n = name.toLowerCase();
  const t = EXAMPLE_IMG.t;
  if (/botox|dysport|xeomin|daxxify|jeuveau|tox|wrinkle relax/.test(n)) return t("botox");
  if (/filler|juvederm|juvéderm|restylane|rha|lip|cheek|chin|sculptra|radiesse/.test(n)) return t("juvederm");
  if (/hydrafacial|hydra|facial|peel|dermaplan/.test(n)) return t("hydrafacial");
  if (/morpheus|microneedl|rf needl|prp|vampire/.test(n)) return t("morpheus8");
  if (/hair removal|cutera|laser genesis/.test(n)) return t("cutera-xeo");
  if (/coolsculpt|fat|body|contour/.test(n)) return t("coolsculpting");
  if (/emsculpt|muscle/.test(n)) return t("emsculpt-neo");
  if (/sofwave|ultherapy|tighten|thermage/.test(n)) return t("sofwave");
  if (/laser|ipl|bbl|harmony|resurfac|photofacial|pigment|age spot/.test(n)) return t("alma-harmony");
  switch (category) {
    case "Injectables": return t("botox");
    case "Laser": return t("alma-harmony");
    case "Body": return t("coolsculpting");
    case "Wellness": return t("emface");
    default: return t("hydrafacial");
  }
}

const RECALL_WEEKS: Record<string, number | null> = { Injectables: 12, Skin: 4, Laser: 6, Body: 8, Wellness: 4, Consult: null };
const CATS = new Set(["Injectables", "Skin", "Laser", "Body", "Wellness", "Consult"]);

export function previewTreatments(rows: PreviewTreatmentRow[] | null): MedspaTreatment[] {
  return (rows ?? []).slice(0, 12).map((r, i) => {
    const name = String(r.name ?? "").slice(0, 80) || `Treatment ${i + 1}`;
    const category = CATS.has(r.category) ? r.category : "Skin";
    const price = Number.isFinite(r.price_cents) ? Math.round(Number(r.price_cents)) : null;
    const member = Number.isFinite(r.member_price_cents) ? Math.round(Number(r.member_price_cents)) : null;
    return {
      id: `tr_${i}`, name, category, recall_weeks: RECALL_WEEKS[category] ?? null, duration_minutes: category === "Injectables" ? 20 : 45,
      price_cents: price, member_price_cents: member,
      description: typeof r.description === "string" ? r.description.slice(0, 240) : "",
      aftercare: [], image_url: hostedUrl(r.image_url) ?? exampleImageFor(name, category),
      is_active: true, booking_url: null,
    };
  });
}

/** One membership named after the spa: the "membership card" in the preview. */
export function previewPlans(name: string, treatments: MedspaTreatment[]): MedspaPlan[] {
  const first = treatments[0] ?? null;
  return [{
    id: "pl_preview", name: `${name} Membership`.slice(0, 80), tagline: "Member pricing on everything", featured: true,
    description: `Join ${name}'s membership: member pricing on the whole menu, points on every visit and members-only offers.`,
    price_cents: 9900, commitment_months: 0, image_url: first?.image_url ?? EXAMPLE_IMG.hero, is_active: true,
    benefits: ["Member pricing on every treatment", "Points on every visit", "Members-only offers and early booking", "Cancel any month"],
    included: first ? [{ treatment_id: first.id, name: first.name, quantity: 1, unit: "session / month", note: "Example. You set what's included." }] : [],
    join_bonus: "Example membership. You set the price and perks when you go live.",
  }];
}

export function previewConfig(row: PreviewRow): MedspaConfig {
  const base = buildExampleMedspaConfig();
  const treatments = previewTreatments(row.treatments);
  return {
    ...DEFAULT_MEDSPA_CONFIG,
    ...base,
    treatments,
    // CP-233: their own team from their site (no photo → initials), never our example staff
    providers: (row.team ?? []).slice(0, 6).map((m, i) => ({
      id: `pr_${i}`, name: String(m.name ?? "").slice(0, 60), title: String(m.title ?? "").slice(0, 60), bio: "",
      photo_url: hostedUrl(m.photo_url), treatment_ids: [], is_active: true,
    })).filter((p) => p.name.length > 1),
    gallery: [], // not their results
    shop: { ...base.shop, items: base.shop.items.filter((s) => s.kind !== "package").map((s, i) => ({ ...s, id: `sh_${i}`, treatment_id: null })) },
    booking: { ...base.booking, phone: row.phone ?? "" },
    example: true,
  };
}

export { EXAMPLE_REWARDS };

export type PreviewReward = { id: string; name: string; description: string; reward_type: string; point_cost: number; image_url: string; terms: null };

/**
 * CP-233: example rewards made from THEIR treatments ("15% off HydraFacial"),
 * instead of our demo clinic's (Emsculpt, CoolSculpting…), which they may not offer.
 * The spa sets its real rewards when it goes live.
 */
export function previewRewards(treatments: MedspaTreatment[], heroUrl: string): PreviewReward[] {
  const short = (n: string) => (n.length > 38 ? `${n.slice(0, 37).trimEnd()}…` : n);
  const used = new Set<string>();
  const take = (cat?: string) => {
    const t = treatments.find((x) => !used.has(x.id) && (!cat || x.category === cat));
    if (t) used.add(t.id);
    return t ?? null;
  };
  const skin = take("Skin");
  const inj = take("Injectables");
  const laser = take("Laser") ?? take("Body");
  const more = take();
  const out: Omit<PreviewReward, "id" | "terms">[] = [
    { name: "$25 off your first visit", description: "Take $25 off any treatment on your first visit.", reward_type: "discount", point_cost: 50, image_url: heroUrl },
    { name: "Complimentary consultation", description: "A one-on-one consultation and a plan built around your goals.", reward_type: "free_item", point_cost: 120, image_url: heroUrl },
  ];
  if (skin) out.push({ name: `15% off ${short(skin.name)}`, description: `Your next ${skin.name}, 15% off.`, reward_type: "discount", point_cost: 200, image_url: skin.image_url ?? heroUrl });
  if (inj) out.push({ name: `$50 off ${short(inj.name)}`, description: `Take $50 off your next ${inj.name} appointment.`, reward_type: "discount", point_cost: 300, image_url: inj.image_url ?? heroUrl });
  if (laser) out.push({ name: `30% off your first ${short(laser.name)}`, description: `Try ${laser.name} at 30% off.`, reward_type: "discount", point_cost: 400, image_url: laser.image_url ?? heroUrl });
  if (more) out.push({ name: `$100 off ${short(more.name)}`, description: `Take $100 off ${more.name}.`, reward_type: "discount", point_cost: 650, image_url: more.image_url ?? heroUrl });
  return out.map((r, i) => ({ ...r, id: `rw_${i}`, terms: null }));
}

/** CP-323: a pitch app's rewards are treatments too: no cash welcome reward. */
export function tourRewards(treatments: MedspaTreatment[], heroUrl: string): PreviewReward[] {
  return previewRewards(treatments, heroUrl).filter((r) => r.name !== "$25 off your first visit");
}

export type TreatmentGift = { id: string; name: string; line: string; imageUrl: string };

/** What the example gift is, by kind of treatment. Never a drug or a dose: injectables get a consult. */
function giftLine(t: MedspaTreatment): string {
  if (/weight|semaglutide|tirzepatide|glp|hormone|\bhrt\b|testosterone|peptide/i.test(t.name)) return "Free first consult";
  switch (t.category) {
    case "Injectables": return "Free consult and skin scan";
    case "Laser": return "First small area on us";
    case "Skin": return "Free add-on with your visit";
    default: return "First session on us";
  }
}

/** CP-323: up to 6 gifts from the spa's own menu, one per category first, each with its own photo. */
export function treatmentGifts(treatments: MedspaTreatment[]): TreatmentGift[] {
  const pool = treatments.filter((t) => t.image_url && t.category !== "Consult" && !/consult/i.test(t.name));
  const out: MedspaTreatment[] = [];
  const cats = new Set<string>(), imgs = new Set<string>();
  const add = (t: MedspaTreatment) => { out.push(t); cats.add(t.category); imgs.add(t.image_url!); };
  for (const t of pool) if (!cats.has(t.category) && !imgs.has(t.image_url!)) add(t);
  for (const t of pool) if (out.length < 6 && !out.includes(t) && !imgs.has(t.image_url!)) add(t);
  for (const t of pool) if (out.length < 3 && !out.includes(t)) add(t);
  return out.slice(0, 6).map((t) => ({ id: t.id, name: t.name, line: giftLine(t), imageUrl: t.image_url! }));
}
