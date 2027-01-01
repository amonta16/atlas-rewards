/**
 * lib/showcase.ts — a real med spa's app, filled in by hand from its own website, for filming
 * product demos (UGC ads) while the store app is in review.
 *
 * Unlike /demo (Glow Aesthetics: our example photos), every photo here is the spa's own, from their
 * site, re-hosted in Supabase storage (business-logos/showcase/<slug>/). Their menu, prices,
 * memberships, packages, gift cards and team are as published on their site on 2026-12-03.
 * The rewards are an example programme (the spa has none yet). Nothing is invented as "their results":
 * no before/afters (the ones on their site are the device maker's).
 *
 * id "example" keeps it on the demo paths everywhere: no database reads or writes for patients,
 * payments and redemptions refused, so filming can never touch real data. No "Preview" bar, no expiry.
 */
import type { Clinic } from "./clinic";
import type { MedspaConfig, MedspaShopItem, MedspaTreatment } from "./medspa";
import type { MedspaPlan } from "./plans";
import { buildExampleMedspaConfig } from "./example";
import { DEFAULT_MEDSPA_CONFIG } from "./medspa";

const STORE = "https://gqmjpntzupnmjooszvcd.supabase.co/storage/v1/object/public/business-logos";
const $ = (dollars: number) => Math.round(dollars * 100);

type ShowcaseDef = () => Omit<Clinic, "primaryRgb">;

function medspaSlo(): Omit<Clinic, "primaryRgb"> {
  const img = (k: string) => `${STORE}/showcase/medspa-slo/${k}.jpg`;
  const prev = (k: string) => `${STORE}/previews/pv-medspa-slo-l-san-luis-obispo-osrw87/${k}.jpg`;
  const t = (id: string, name: string, category: string, minutes: number, recall: number | null, price: number | null, image: string, description: string): MedspaTreatment => ({
    id, name, category, duration_minutes: minutes, recall_weeks: recall, price_cents: price == null ? null : $(price),
    member_price_cents: null, description, aftercare: [], image_url: image, is_active: true, booking_url: null,
  });
  const treatments: MedspaTreatment[] = [
    t("tr_hydra", "HydraFacial", "Skin", 60, 5, 179, img("hydrafacial"), "Deep cleanse, extract and hydrate in one visit. Glow after one session, best repeated every 4–6 weeks."),
    t("tr_tox", "Neuromodulators", "Injectables", 20, 12, null, img("tox"), "Smooth frown lines, forehead lines and crow's feet. Results in about 2 weeks, lasting 3–4 months."),
    t("tr_iv", "IV Therapy", "Wellness", 45, 4, null, img("iv"), "Fluids, vitamins and amino acids straight to your bloodstream for hydration, energy and recovery."),
    t("tr_micro", "Microneedling", "Skin", 60, 6, null, img("microneedling"), "MD Pen collagen induction for texture, fine lines and scarring. Add PRP, PRF or PRX."),
    t("tr_xerf", "XERF Skin Tightening & Lifting", "Laser", 60, 26, null, prev("treatment-8413415eab"), "Non-invasive radiofrequency for firmer, lifted skin. No downtime."),
    t("tr_nad", "NAD+ Therapy", "Wellness", 90, 4, null, img("nad"), "A cellular reset for energy, focus and longevity, as an infusion or injections."),
    t("tr_red", "Red Light & Infrared Sauna", "Wellness", 30, 2, null, img("redlight"), "Cellular recovery, circulation and relaxation through light and heat."),
    t("tr_scalp", "Scalp Treatment & Hair Restoration", "Skin", 45, 4, null, img("scalp"), "Exfoliate and nourish the scalp for healthier, fuller-looking hair. Builds over a series."),
    t("tr_styku", "Styku 3D Body Imaging", "Body", 15, 8, null, img("styku"), "A 35-second contactless 3D body scan with 20+ measurements to track your progress."),
    t("tr_weight", "Medical Weight Loss", "Wellness", 30, 4, null, img("weightloss"), "Medically supervised GLP-1 programs, built around you by our nurses."),
    t("tr_massage", "Swedish Massage", "Body", 60, 4, null, img("massage"), "A classic full-body massage for stress relief and muscle relaxation."),
  ];

  const plan = (id: string, name: string, tagline: string, price: number, months: number, image: string, benefits: string[], description: string, featured = false): MedspaPlan => ({
    id, name, tagline, description, price_cents: $(price), commitment_months: months, image_url: image, benefits, featured, is_active: true,
    included: [{ treatment_id: "tr_iv", name: "IV drip", quantity: 1, unit: "session / month", note: "Excludes NAD, high-dose vitamin C, iron and methylene blue infusions.", group: "Receive the following every month" }],
    join_bonus: "Membership doesn't cancel itself. Let the front desk know when billing should pause or stop.",
  });
  const plans: MedspaPlan[] = [
    plan("pl_iv_12", "Year-Long Wellness", "12 months of IV · best value", 149, 12, img("iv-12"),
      ["A monthly IV drip", "15% off vitamin injections", "A free B12 shot or IV add-on every month", "12 Power Plate sessions", "1 free Styku scan"],
      "A full year of monthly IV therapy, member pricing, Power Plate sessions and a Styku body scan. Saves up to $1,300.", true),
    plan("pl_iv_6", "6 Month IV Membership", "Save up to $540", 159, 6, img("iv-6"),
      ["A monthly IV drip", "15% off vitamin injections", "A free B12 shot or IV add-on every month", "6 Power Plate sessions"],
      "Six months of monthly IV therapy with member pricing and Power Plate sessions."),
    plan("pl_iv_1", "Monthly IV Membership", "No long-term commitment", 169, 0, img("iv-monthly"),
      ["A monthly IV drip", "15% off vitamin injections", "No long-term commitment"],
      "Consistent hydration and energy with a monthly IV and 15% off all vitamin injections."),
  ];

  const pkg = (id: string, name: string, price: number, image: string, treatment: string | null, sessions: number | null, description: string, featured = true): MedspaShopItem => ({
    id, kind: "package", name, description, price_cents: $(price), member_price_cents: null, image_url: image,
    treatment_id: treatment, sessions, amounts: [], pickup_note: "", featured, is_active: true,
  });
  const items: MedspaShopItem[] = [
    pkg("sh_kluxe", "K-Luxe+ Glow & GO", 2200, img("kluxe"), "tr_xerf", 1, "XERF skin tightening and Ultra skin brightening in one treatment, plus a Glow Up IV. Save $1,250."),
    pkg("sh_ultra3", "Ultra Laser Face, 3 pack", 900, img("room"), null, 3, "Lutronic Ultra Laser for a luminous, even complexion. Three face treatments."),
    pkg("sh_prx5", "PRX Face, 5 pack", 1800, img("prx"), null, 5, "Needle-free biorejuvenation for instant tightening and glow. Five face treatments."),
    { id: "sh_gift", kind: "gift_card", name: "Med Spa SLO gift card", description: "Give the gift of wellness: hydration, glow and longevity included.", price_cents: null, member_price_cents: null, image_url: img("lounge"), treatment_id: null, sessions: null, amounts: [20000, 40000, 100000], pickup_note: "", featured: true, is_active: true },
  ];

  const base = buildExampleMedspaConfig();
  const cfg: MedspaConfig = {
    ...DEFAULT_MEDSPA_CONFIG,
    ...base,
    treatments,
    providers: [
      { id: "pr_kristie", name: "Kristie Geiges", title: "Owner, RN", bio: "With over 18 years of nursing experience, Kristie brings clinical expertise and genuine care to every treatment.", photo_url: prev("team-c63226588d"), treatment_ids: [], is_active: true },
      { id: "pr_chad", name: "Dr. Chad Carman", title: "Medical Director, DO", bio: "", photo_url: prev("team-a1432f714b"), treatment_ids: [], is_active: true },
      { id: "pr_brandi", name: "Brandi Bozeman", title: "Nurse", bio: "", photo_url: prev("team-c7b6bf42cd"), treatment_ids: [], is_active: true },
      { id: "pr_marijke", name: "Marijke", title: "Esthetician", bio: "", photo_url: prev("team-8116c111f7"), treatment_ids: [], is_active: true },
      { id: "pr_grace", name: "Grace", title: "Esthetician & Massage Practitioner", bio: "", photo_url: prev("team-50ea7107fa"), treatment_ids: [], is_active: true },
    ],
    gallery: [],
    shop: { ...base.shop, intro: "Treatment packages, memberships and gift cards.", items },
    booking: { ...base.booking, phone: "(805) 457-3244" },
    example: true,
  };

  const reward = (i: number, name: string, description: string, point_cost: number, image: string, reward_type = "free_item") =>
    ({ id: `rw_${i}`, name, description, reward_type, point_cost, image_url: image, terms: null });

  return {
    id: "example", slug: "medspa-slo", name: "Med Spa SLO",
    logoUrl: `${STORE}/previews/pv-medspa-slo-l-san-luis-obispo-osrw87-1d81af22.png`,
    appIconUrl: `${STORE}/previews/pv-medspa-slo-l-san-luis-obispo-osrw87-1d81af22.png`,
    offersOn: true, pointsPerDollar: 1, visitPoints: 50, reviewPoints: 20, referralPoints: 30,
    googleReviewUrl: "https://www.google.com/maps/search/?api=1&query=Med+Spa+SLO+San+Luis+Obispo",
    about: "Med Spa SLO blends medical grade care with a relaxing lounge experience, supporting your longevity, wellness and natural beauty at every stage of life. Guided by compassionate nurses in downtown San Luis Obispo.",
    heroUrl: img("hero"), primary: "#447F72",
    phone: "(805) 457-3244", address: "867 Pacific St Ste 110, San Luis Obispo, CA 93401", joinCode: null,
    cfg, plans,
    rewards: [
      reward(0, "Free B12 shot", "A complimentary B12 shot on your next visit.", 100, img("iv-team")),
      reward(1, "$25 off a HydraFacial", "Take $25 off your next HydraFacial.", 150, img("hydrafacial"), "discount"),
      reward(2, "Free red light session", "One red light & infrared session, on us.", 250, img("redlight")),
      reward(3, "Free Styku 3D body scan", "A full 3D body scan with 20+ measurements ($100 value).", 350, img("styku")),
      reward(4, "$50 off neuromodulators", "Take $50 off your next neuromodulator appointment.", 450, img("tox"), "discount"),
      reward(5, "Free IV drip", "One IV drip from the standard menu, on us.", 900, img("iv")),
    ],
    membership: null, isExample: true, showcase: true, askOn: true,
  };
}

const SHOWCASES: Record<string, ShowcaseDef> = { "medspa-slo": medspaSlo };

export const isShowcaseSlug = (slug: string) => Object.prototype.hasOwnProperty.call(SHOWCASES, slug);
export const showcaseDef = (slug: string): ShowcaseDef | null => (isShowcaseSlug(slug) ? SHOWCASES[slug] : null);

/** Letters and digits only, lower case: "MedSpa Slo", "med spa slo" and "Med Spa SLO" all read "medspaslo". */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Find your location: showcases aren't rows in `businesses`, so the database search never sees them.
 * A query matches a showcase's name or its address, spaces and capitals ignored.
 */
export function searchShowcases(q: string): { slug: string; name: string; logoUrl: string | null; address: string | null }[] {
  const needle = squash(q);
  if (needle.length < 2) return [];
  return Object.entries(SHOWCASES).flatMap(([slug, def]) => {
    const c = def();
    const hay = [c.name, slug, c.address ?? ""].map(squash);
    return hay.some((h) => h.includes(needle)) ? [{ slug, name: c.name, logoUrl: c.logoUrl, address: c.address }] : [];
  });
}
