/**
 * The clinic a patient is looking at, in one request-memoized lookup.
 *
 * Real clinics come from `businesses` (layout_preset = "medspa"). The slug
 * "demo" is the built-in example clinic: no database, used for sales demos
 * and for developing the app without Supabase keys.
 */
import { cache } from "react";
import { createClient } from "@atlas/core/supabase/server";
import { readMembership, type MembershipRow, type MembershipView } from "@atlas/core/membership";
import { readMedspaConfig, type MedspaConfig } from "./medspa";
import { buildExampleMedspaConfig, EXAMPLE_IMG, EXAMPLE_REWARDS } from "./example";
import { examplePlans, readPlans, type MedspaPlan } from "./plans";
import { showcaseDef } from "./showcase";
import { storeSafeDeep } from "./store-safe";
import { safeTimezone } from "./expiry";
import { getPreviewRow, isTourSlug, tourRewards, hostedUrl, monogramDataUri, PREVIEW_SLUG_RE, previewConfig, previewPlans, previewRewards, safeFont, type PreviewRow } from "./preview";

export const DEMO_SLUG = "demo";

export type ClinicReward = {
  id: string; name: string; description: string | null; reward_type: string;
  point_cost: number; image_url: string | null; terms?: string | null;
  /** CP-336: days the reward stays open once unlocked (null = never expires), and the treatment it takes money off. */
  expires_after_days?: number | null; treatment_id?: string | null; treatment_discount_type?: string | null; treatment_discount_value?: number | null;
};

export type Clinic = {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  /** Square home-screen icon (businesses.app_icon_url), falls back to the logo. */
  appIconUrl: string | null;
  /** Automated offers / gifts switched on (businesses.widget_config.offers): drives the Home scratch gift. */
  offersOn: boolean;
  /** Point rules the desk shows (businesses.point_rules): points per $1 and per visit. */
  pointsPerDollar: number;
  visitPoints: number;
  /** Points for a Google review / a friend joining (businesses.point_rules). 0 hides the row. */
  reviewPoints: number;
  referralPoints: number;
  googleReviewUrl: string | null;
  /** "About us" on Home (businesses.welcome_message). */
  about: string | null;
  heroUrl: string | null;
  /** Brand accent as hex and as "r g b" for Tailwind's rgb(var(--p-rgb)). */
  primary: string;
  primaryRgb: string;
  phone: string | null;
  address: string | null;
  joinCode: string | null;
  /** The clinic's own time zone: expiry labels count its calendar days. */
  timezone?: string;
  /** CP-342: the Ask tab is on here (it takes the Scan tab's place). Always on for examples; real clinics are switched on by Atlas. */
  askOn: boolean;
  cfg: MedspaConfig;
  plans: MedspaPlan[];
  rewards: ClinicReward[];
  membership: MembershipView | null;
  isExample: boolean;
  /** CP-232: set when this is an instant app preview (slug "pv-…"), not a live clinic. */
  preview?: { treatmentsAreExamples: boolean; areaOpen: boolean | null; expiresAt: string; font: string | null };
  /** A real spa's app filled in from its own website, for filming demos (lib/showcase.ts). Never indexed. */
  showcase?: boolean;
  /** CP-323: a pitch app the team built for a door visit (slug "pv-tour-…"): the full app, no preview bar, sales page or expiry. Never indexed. */
  tour?: { font: string | null };
};

type BusinessRow = {
  id: string; slug: string; name: string; logo_url: string | null; hero_image_url: string | null;
  brand_colors: { primary?: string } | null; contact_info: { phone?: string; address?: string; timezone?: string } | null;
  medspa_config: unknown; layout_preset: string | null; is_demo: boolean | null; join_code: string | null;
  membership_image_url: string | null; status: string | null; app_icon_url: string | null; widget_config: { offers?: boolean } | null; point_rules: { purchase_per_dollar?: number; visit?: number; review?: number; referral_referrer?: number } | null; google_review_url: string | null; welcome_message: string | null;
};

const COLUMNS = "id, slug, name, logo_url, hero_image_url, brand_colors, contact_info, medspa_config, layout_preset, is_demo, join_code, membership_image_url, status, app_icon_url, widget_config, point_rules, google_review_url, welcome_message";

export const getClinic = cache(async (slug: string): Promise<Clinic | null> => {
  const clean = slug.toLowerCase();
  if (clean === DEMO_SLUG) return exampleClinic();
  const show = showcaseDef(clean);
  if (show) { const c = show(); return { ...c, primaryRgb: hexToRgb(c.primary) }; }
  // CP-232: instant app previews. A live business can't be shadowed: no preview row → normal lookup.
  if (PREVIEW_SLUG_RE.test(clean)) {
    const p = await getPreviewRow(clean).catch((e) => { console.error("[clinic] preview lookup failed", e); return null; });
    if (p) return previewClinic(p);
  }

  const supabase = createClient();
  const { data, error } = await supabase.from("businesses").select(COLUMNS).eq("slug", clean).maybeSingle();
  if (error) throw new Error(`clinic lookup failed: ${error.message}`);
  const b = data as BusinessRow | null;
  if (!b || b.layout_preset !== "medspa" || b.status === "archived") return null;

  const [billing, rewards, ask] = await Promise.all([
    supabase.rpc("membership_billing_public", { p_business_id: b.id }),
    // "*": the CP-336 columns are read when they exist, and an older database still answers.
    supabase.from("rewards").select("*")
      .eq("business_id", b.id).eq("is_active", true).eq("show_in_store", true).order("point_cost", { ascending: true }),
    supabase.rpc("ask_is_on", { p_business_id: b.id }), // on unless paused or something is missing (CP-343); an error reads as off: the Scan tab shows
  ]);
  const row = ((Array.isArray(billing.data) ? billing.data[0] : billing.data) ?? null) as MembershipRow;
  const membership = row ? readMembership(row) : null;
  const cfg = readMedspaConfig(b.medspa_config);
  const primary = b.brand_colors?.primary || "#1E5BD8";
  return {
    id: b.id, slug: b.slug, name: b.name, logoUrl: b.logo_url, appIconUrl: b.app_icon_url ?? b.logo_url, offersOn: !!b.widget_config?.offers, pointsPerDollar: Number(b.point_rules?.purchase_per_dollar ?? 1) || 0, visitPoints: Number(b.point_rules?.visit ?? 0) || 0, reviewPoints: Number(b.point_rules?.review ?? 0) || 0, referralPoints: Number(b.point_rules?.referral_referrer ?? 0) || 0, googleReviewUrl: b.google_review_url, about: b.welcome_message, heroUrl: b.hero_image_url,
    primary, primaryRgb: hexToRgb(primary),
    phone: b.contact_info?.phone ?? null, address: b.contact_info?.address ?? null, joinCode: b.join_code, timezone: safeTimezone(b.contact_info?.timezone),
    askOn: ask.data === true, cfg, membership,
    plans: readPlans(cfg, membership, (row as { image_url?: string | null } | null)?.image_url ?? b.membership_image_url),
    rewards: ((rewards.data ?? []) as ClinicReward[]).map(readReward),
    isExample: !!cfg.example,
  };
});

const readReward = (r: ClinicReward): ClinicReward => ({
  id: r.id, name: r.name, description: r.description, reward_type: r.reward_type, point_cost: r.point_cost, image_url: r.image_url, terms: r.terms,
  expires_after_days: r.expires_after_days ?? null, treatment_id: r.treatment_id ?? null,
  treatment_discount_type: r.treatment_discount_type ?? null, treatment_discount_value: r.treatment_discount_value ?? null,
});

function exampleClinic(): Clinic {
  const cfg = buildExampleMedspaConfig();
  // Stable ids so links survive a reload (buildExample makes fresh random ones).
  cfg.treatments = cfg.treatments.map((t, i) => ({ ...t, id: `tr_${i}` }));
  cfg.shop.items = cfg.shop.items.map((s, i) => ({ ...s, id: `sh_${i}`, treatment_id: null }));
  // App Review opens this clinic: no brand names, FDA/efficacy claims or before/after photos
  // (store-safe.ts). Plans are built first because they look treatments up by brand name.
  const plans = storeSafeDeep(examplePlans(cfg.treatments));
  const safeCfg = storeSafeDeep({ ...cfg, gallery: [] });
  const primary = "#1E5BD8";
  return {
    id: "example", slug: DEMO_SLUG, name: "Glow Aesthetics", logoUrl: null, appIconUrl: null, offersOn: true, pointsPerDollar: 1, visitPoints: 50, reviewPoints: 20, referralPoints: 30, googleReviewUrl: "https://www.google.com/maps", about: "Glow Aesthetics is a physician-led med spa in San Luis Obispo. Natural results, honest advice, and a plan built around your skin.", heroUrl: EXAMPLE_IMG.hero,
    primary, primaryRgb: hexToRgb(primary), phone: "(805) 555-0142", address: "1200 Marsh St, San Luis Obispo, CA",
    joinCode: "GLOW", askOn: true, plans,
    cfg: { ...safeCfg, ask: { name: "Dana", title: "Owner", photo_url: "/medspa-example/lib-mood.jpg", greeting: "", starters: [], reply_time: "", mascot: true } },
    rewards: storeSafeDeep(EXAMPLE_REWARDS.map((r, i) => ({
      ...r, id: `rw_${i}`, terms: null,
      // CP-336: one reward shows the expiry and the reduced price.
      ...(r.name.includes("HydraFacial") ? { expires_after_days: 3, treatment_id: "tr_0", treatment_discount_type: "percent", treatment_discount_value: 15 } : {}),
    }))),
    membership: null, isExample: true,
  };
}

/**
 * CP-232: an instant app preview as a clinic. id "example" puts it on the demo
 * clinic's paths everywhere (no database reads or writes for patients, payments
 * and redemptions refused), so a preview can never touch real data.
 */
function previewClinic(p: PreviewRow): Clinic {
  const cfg = previewConfig(p);
  const primary = /^#[0-9a-f]{6}$/i.test(p.colors?.primary ?? "") ? p.colors!.primary! : "#4A3F38";
  const logo = p.logo_url && /^https:\/\//.test(p.logo_url) ? p.logo_url : monogramDataUri(p.business_name, primary);
  const hero = hostedUrl(p.hero_url) ?? EXAMPLE_IMG.hero;
  const tour = isTourSlug(p.slug);
  return {
    id: "example", slug: p.slug, name: p.business_name, logoUrl: logo, appIconUrl: logo, offersOn: true,
    pointsPerDollar: 1, visitPoints: 50, reviewPoints: 20, referralPoints: 30, googleReviewUrl: null,
    about: typeof p.about === "string" ? p.about.slice(0, 600) : null, heroUrl: hero,
    primary, primaryRgb: hexToRgb(primary), phone: p.phone, address: p.address, joinCode: null,
    askOn: true, cfg, plans: previewPlans(p.business_name, cfg.treatments),
    rewards: tour ? tourRewards(cfg.treatments, hero) : previewRewards(cfg.treatments, hero),
    membership: null, isExample: true,
    ...(tour ? { tour: { font: safeFont(p.font_family) } } : { preview: { treatmentsAreExamples: p.treatments_are_examples, areaOpen: p.area_open, expiresAt: p.expires_at, font: safeFont(p.font_family) } }),
  };
}

export function hexToRgb(hex: string): string {
  const m = hex.replace("#", "").match(/^([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return "30 91 216";
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(" ");
}

export function treatmentById(c: Clinic, id: string) {
  return c.cfg.treatments.find((t) => t.id === id && t.is_active) ?? null;
}

export function activeTreatments(c: Clinic) {
  return c.cfg.treatments.filter((t) => t.is_active);
}

/** CP-241: is the AI skin scan on? Live clinics opt in from App Builder; the demo and instant previews show it by default. */
export function skinScanOn(c: Clinic): boolean {
  return c.cfg.skin_scan?.enabled ?? c.isExample;
}
