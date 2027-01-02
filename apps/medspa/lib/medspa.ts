/**
 * lib/medspa.ts — CP-185 · Med spa practice model
 *
 * Everything the med spa builder edits lives in ONE jsonb column,
 * businesses.medspa_config (added in CP-185, default '{}'). Non-med-spa
 * businesses never read it: the builder only shows the med spa tabs when
 * layout_preset === "medspa", and the patient-app modules that read this
 * config are listed only in LAYOUT_PRESETS.medspa.home.
 *
 * What is REAL today vs. what is a placeholder is spelled out per section
 * in the builder (MedspaStudio). Short version:
 *   · Treatments, providers, aftercare, gallery, credit rules — stored and
 *     rendered in the patient app.
 *   · Treatment log — real table (medspa_treatment_log); the desk writes it,
 *     the patient's "next treatment" card reads it.
 *   · Recall sending — NOT built. The config (timing + message) is stored
 *     and previewed; nothing sends yet. The builder says so.
 *   · Credit balance — computed from months paid × monthly credit minus
 *     credit used on logged treatments. No ledger table yet; labeled
 *     "estimated" in the builder.
 */

export type MedspaTreatment = {
  id: string;
  name: string;
  /** Short menu group: "Injectables", "Skin", "Laser", "Body", "Wellness". */
  category: string;
  /** How long results last → when recall fires. null = no recall (consults). */
  recall_weeks: number | null;
  /** 0 = not known: the app leaves the length out. */
  duration_minutes: number;
  price_cents: number | null;
  /** Shown to members when credits/memberships are on. null = same price. */
  member_price_cents: number | null;
  description: string;
  /** One instruction per line. Shown in the app after a logged treatment. */
  aftercare: string[];
  image_url: string | null;
  is_active: boolean;
  /**
   * CP-207 (Dermis model): this treatment's page on the practice's own
   * booking system (Boulevard, Vagaro, Mangomint, Zenoti, Square, Acuity,
   * a Calendly…). "Book" opens it. Blank → the practice-wide link, then
   * call / text the clinic.
   */
  booking_url?: string | null;
  /** CP-345: body areas and concerns (lib/treatment-areas.ts). Missing = picked from the name. */
  areas?: string[];
};

export type MedspaProvider = {
  id: string;
  name: string;
  /** "Nurse injector, RN" / "Medical director, MD" / "Licensed esthetician". */
  title: string;
  bio: string;
  photo_url: string | null;
  /** Treatment ids this provider performs. Empty = all. */
  treatment_ids: string[];
  is_active: boolean;
};

export type MedspaGalleryItem = {
  id: string;
  title: string;
  treatment_id: string | null;
  before_url: string | null;
  after_url: string | null;
  caption: string;
  /** Written patient consent on file. Items without it never render publicly. */
  consent: boolean;
};

export type MedspaCredits = {
  enabled: boolean;
  /** Monthly credit the membership banks toward treatments. */
  monthly_credit_cents: number;
  /** How many unused months can roll forward. 0 = use it or lose it. */
  rollover_months: number;
  /** Shown under the balance in the app. */
  note: string;
};

export type MedspaRecall = {
  enabled: boolean;
  /** Days BEFORE the due date the first reminder goes out. */
  lead_days: number;
  /** Days AFTER the due date the quiet-patient follow-up goes out. */
  followup_days: number;
  channel: "push" | "sms" | "both";
  /** Templates. Tokens: {first_name} {treatment} {practice} {due_date} {incentive} */
  message_due: string;
  message_followup: string;
  /** Optional sweetener appended via {incentive}. Empty = none. */
  incentive: string;
};

/* ───────────── CP-190: Shop ───────────── */

export type ShopKind = "package" | "product" | "gift_card";

export type MedspaShopItem = {
  id: string;
  kind: ShopKind;
  name: string;
  description: string;
  /** Price per unit. Gift cards: unused (amounts below). null = not for sale yet ("Ask at the desk"). */
  price_cents: number | null;
  member_price_cents: number | null;
  image_url: string | null;
  /** package: which treatment the sessions are for, and how many. */
  treatment_id: string | null;
  sessions: number | null;
  /** gift_card: the amounts a patient can choose. */
  amounts: number[];
  /** product: show "Pick up at your next visit". */
  pickup_note: string;
  featured: boolean;
  is_active: boolean;
};

export type MedspaShop = {
  enabled: boolean;
  /** "stripe" uses the practice's connected Stripe account; "in_person" reserves and they pay at the desk. */
  pay_mode: "stripe" | "in_person";
  intro: string;
  items: MedspaShopItem[];
  /**
   * CP-207: pay-over-time options at checkout (Stripe on the practice's
   * connected account). Each must also be turned on in the practice's own
   * Stripe dashboard → Settings → Payment methods.
   */
  financing: { klarna: boolean; affirm: boolean };
};

export const DEFAULT_MEDSPA_SHOP: MedspaShop = {
  enabled: false,
  pay_mode: "stripe",
  intro: "Treatment packages, skincare we use in the room, and gift cards.",
  items: [],
  // CP-325: off for new clinics. Many California med spas use Cherry instead (cherry_url below).
  financing: { klarna: false, affirm: false },
};

/* ───────────── CP-207 · financing (Klarna, Affirm via Stripe) ───────────── */

export type FinancingMethod = "klarna" | "affirm";

/** US order limits Stripe enforces per method (cents). Outside them the tile is disabled. */
export const FINANCING_LIMITS: Record<FinancingMethod, { min: number; max: number; label: string }> = {
  klarna: { min: 3_500, max: 1_000_000, label: "Klarna" },
  affirm: { min: 5_000, max: 3_000_000, label: "Affirm" },
};

/** Interest-free "pay in 4" applies up to about this total (Klarna's US cap). */
export const PAY_IN_4_MAX = 200_000;

export function financingFits(m: FinancingMethod, totalCents: number): boolean {
  const l = FINANCING_LIMITS[m];
  return totalCents >= l.min && totalCents <= l.max;
}

/** Financing methods the practice offers that fit this total. */
export function financingFor(shop: MedspaShop, totalCents: number | null): FinancingMethod[] {
  if (totalCents == null) return [];
  return (["klarna", "affirm"] as FinancingMethod[]).filter((m) => shop.financing[m] && financingFits(m, totalCents));
}

/** "Klarna or Affirm" / "Klarna" */
export function financingNames(ms: FinancingMethod[]): string {
  return ms.map((m) => FINANCING_LIMITS[m].label).join(" or ");
}

/* ───────────── CP-325 · Cherry (patient financing) ───────────── */

/**
 * The clinic's own Cherry page (pay.withcherry.com/…), or null. Only Cherry's domain over https passes,
 * so a typo can't send a patient's loan application anywhere else.
 */
export function cherryLink(cfg: Pick<MedspaConfig, "cherry_url">): string | null {
  const url = cleanUrl(cfg.cherry_url);
  if (!url) return null;
  const u = new URL(url);
  return u.protocol === "https:" && !u.username && !u.port && (u.hostname === "withcherry.com" || u.hostname.endsWith(".withcherry.com")) && u.pathname.length > 1 ? u.toString() : null;
}

/* ───────────── CP-332 · which payment plan the clinic offers ───────────── */

/** cherry = treatments, on Cherry's own page · lender = Klarna or Affirm at the Shop's card checkout · both = each in its own place. */
export type PayPlan = "none" | "cherry" | "lender" | "both";

/**
 * The clinic's answer. What is really switched on wins, so a clinic set up before the question existed has
 * already answered it. null = nobody has chosen yet. ready = patients see it: Cherry also needs its link.
 */
export function payPlan(cfg: Pick<MedspaConfig, "cherry_url" | "shop" | "pay_plan">): { plan: PayPlan | null; ready: boolean } {
  const cherry = !!cherryLink(cfg), lender = cfg.shop.financing.klarna || cfg.shop.financing.affirm;
  if (!cherry && (cfg.pay_plan === "cherry" || cfg.pay_plan === "both")) return { plan: lender ? "both" : "cherry", ready: false };
  const plan: PayPlan | null = cherry ? (lender ? "both" : "cherry") : lender ? "lender" : cfg.pay_plan === "none" ? "none" : null;
  return { plan, ready: plan !== null };
}

/** Writes the answer into the settings the app reads. `last` keeps a link or lender that was there before a change of mind. */
export function withPayPlan<T extends MedspaConfig>(cfg: T, plan: PayPlan, last: { cherry_url: string; lender: FinancingMethod }): T {
  const cherry = plan === "cherry" || plan === "both", lender = plan === "lender" || plan === "both";
  return {
    ...cfg, pay_plan: plan, cherry_url: cherry ? cfg.cherry_url || last.cherry_url : "",
    shop: { ...cfg.shop, financing: { klarna: lender && last.lender === "klarna", affirm: lender && last.lender === "affirm" } },
  };
}

/* ───────────── CP-207 · booking (the Dermis model) ───────────── */

export type MedspaBooking = {
  /** Practice-wide scheduling page, used when a treatment has no link of its own. */
  default_url: string;
  /** Number patients call. Blank → the business phone from Brand → Contact. */
  phone: string;
  /** Offer "Text us" (SMS) with a pre-filled message. */
  text: boolean;
  /** WhatsApp number (digits, country code first). Blank = no WhatsApp button. */
  whatsapp: string;
  /** Pre-filled text / WhatsApp message. {treatment} and {practice} are filled in. */
  message: string;
  /**
   * The ONE way patients book, chosen in the builder. Unset = older clinics:
   * every configured option is shown (link → text → WhatsApp → call).
   */
  method?: BookingMethod;
};

export type BookingMethod = "online" | "text" | "whatsapp" | "call";
export const BOOKING_METHOD_LABEL: Record<BookingMethod, string> = { online: "Booking link", text: "Text", whatsapp: "WhatsApp", call: "Call" };

export const DEFAULT_MEDSPA_BOOKING: MedspaBooking = {
  default_url: "",
  phone: "",
  text: true,
  whatsapp: "",
  message: "Hi {practice}! I'd like to book {treatment}.",
};

/** Accept "boulevard.io/…" as typed; only http(s) links pass. */
export function cleanUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try { const u = new URL(withScheme); return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null; } catch { return null; }
}

export type BookingOptions = {
  /** External scheduling page for this treatment (or the practice-wide one). */
  url: string | null;
  /** Whether that link is the treatment's own (deep link) or the general page. */
  deep: boolean;
  /** tel: target (digits) or null. */
  phone: string | null;
  sms: string | null;
  whatsapp: string | null;
  message: string;
};

/**
 * What "Book" does for a treatment, Dermis-style:
 * treatment link → practice link → call / text / WhatsApp the clinic.
 */
export function bookingOptions(booking: MedspaBooking, practice: string, contactPhone: string | null | undefined, treatment: Pick<MedspaTreatment, "name" | "booking_url"> | null): BookingOptions {
  const own = cleanUrl(treatment?.booking_url);
  const url = own ?? cleanUrl(booking.default_url);
  const digits = (s: string | null | undefined) => (s ?? "").replace(/[^\d+]/g, "") || null;
  const phone = digits(booking.phone) ?? digits(contactPhone);
  const message = (booking.message || DEFAULT_MEDSPA_BOOKING.message)
    .replaceAll("{practice}", practice)
    .replaceAll("{treatment}", treatment?.name ? treatment.name : "an appointment");
  const whatsapp = digits(booking.whatsapp)?.replace(/^\+/, "") ?? null;
  const m = booking.method;
  if (m) {
    // One method only. If it isn't filled in (e.g. "Booking link" with no link), fall back to Call so nobody is stuck.
    const only: BookingOptions = {
      url: m === "online" ? url : null, deep: m === "online" && !!own,
      phone: m === "call" ? phone : null, sms: m === "text" ? phone : null,
      whatsapp: m === "whatsapp" ? whatsapp : null, message,
    };
    return only.url || only.phone || only.sms || only.whatsapp ? only : { ...only, phone };
  }
  return {
    url, deep: !!own, phone,
    sms: booking.text ? phone : null,
    whatsapp,
    message,
  };
}

/** True when a patient has ANY way to book from the app (external link or a way to reach the clinic). */
export function hasBookingPath(cfg: MedspaConfig, contactPhone: string | null | undefined): boolean {
  const o = bookingOptions(cfg.booking, "", contactPhone, null);
  return !!(o.url || o.phone || o.whatsapp || cfg.treatments.some((t) => t.is_active && cleanUrl(t.booking_url)));
}

/** Starter shop an owner can load and price. Names are generic on purpose (no brand names). */
export const MEDSPA_STARTER_SHOP: Omit<MedspaShopItem, "id">[] = [
  { kind: "package", name: "HydraFacial, 3 sessions", description: "Three facials to use over the next few months. Save versus booking one at a time.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: 3, amounts: [], pickup_note: "", featured: true, is_active: true },
  { kind: "package", name: "Laser hair removal, 6 sessions", description: "A full series for one area, spaced about six weeks apart.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: 6, amounts: [], pickup_note: "", featured: true, is_active: true },
  { kind: "package", name: "Microneedling, 3 sessions", description: "The recommended series for texture and scarring.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: 3, amounts: [], pickup_note: "", featured: false, is_active: true },
  { kind: "product", name: "Daily mineral sunscreen SPF 50", description: "The SPF we recommend after every treatment.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: null, amounts: [], pickup_note: "Ready at the front desk on your next visit.", featured: true, is_active: true },
  { kind: "product", name: "Hydrating serum", description: "Hyaluronic serum for the days after a facial or peel.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: null, amounts: [], pickup_note: "Ready at the front desk on your next visit.", featured: false, is_active: true },
  { kind: "product", name: "Gentle cleanser", description: "The cleanser we use in the room.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: null, amounts: [], pickup_note: "Ready at the front desk on your next visit.", featured: false, is_active: true },
  { kind: "gift_card", name: "Gift card", description: "Good for any treatment or product. Never expires.", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: null, amounts: [5000, 10000, 25000], pickup_note: "", featured: true, is_active: true },
];

export const SHOP_KIND_LABEL: Record<ShopKind, string> = { package: "Packages", product: "Skincare", gift_card: "Gift cards" };

export type ShopOrderRow = {
  id: string; business_id: string; user_id: string; item_id: string; item_name: string; kind: ShopKind;
  quantity: number; amount_cents: number; status: "pending" | "reserved" | "paid" | "fulfilled" | "cancelled" | "refunded";
  pay_method: "stripe" | "in_person"; treatment_id: string | null; sessions_total: number | null; sessions_used: number;
  gift_code: string | null; gift_balance_cents: number | null; recipient_name: string | null; recipient_note: string | null;
  created_at: string; paid_at: string | null; fulfilled_at: string | null;
};

/** Server-side price for a shop line, members get member_price when set. null = not purchasable. */
export function shopPrice(item: MedspaShopItem, isMember: boolean, giftAmount?: number | null): number | null {
  if (item.kind === "gift_card") return giftAmount && item.amounts.includes(giftAmount) ? giftAmount : null;
  if (item.price_cents == null || item.price_cents <= 0) return null;
  return isMember && item.member_price_cents != null && item.member_price_cents > 0 ? item.member_price_cents : item.price_cents;
}

/**
 * CP-342 · How the Ask tab looks. Whether it is ON lives in the database (ask_clinics), never here,
 * so an old builder tab saving this config can't switch it.
 */
export type MedspaAsk = {
  /** The real person who welcomes patients ("Dana", "Owner"). Blank: the clinic greets them instead. */
  name: string; title: string;
  /** Their photo. Blank: the clinic's own cover photo. */
  photo_url: string | null;
  greeting: string;
  /** Up to 4. Empty: picked from the menu. */
  starters: string[];
  /** "within a few hours" → "They usually reply within a few hours." */
  reply_time: string;
  /** CP-344: Atlas the astronaut is the face of the AI assistant. Off: the assistant has no face. */
  mascot: boolean;
};
export const DEFAULT_MEDSPA_ASK: MedspaAsk = { name: "", title: "", photo_url: null, greeting: "", starters: [], reply_time: "", mascot: true };
/** The first line patients see. The person in the photo says hello (CP-353, the first mockup); the lines under it always say an AI assistant answers. */
export function askHeading(a: MedspaAsk, clinicName: string): string {
  const name = a.name.trim();
  return a.greeting.trim() || (name && a.photo_url ? `Hi, I'm ${name}${/\bowner\b/i.test(a.title) ? ", the owner" : ""}` : `Welcome to ${clinicName}`);
}
export function readMedspaAsk(raw: unknown): MedspaAsk {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return {
    name: s(r.name, 40), title: s(r.title, 60), photo_url: s(r.photo_url, 600) || null, greeting: s(r.greeting, 80),
    starters: (Array.isArray(r.starters) ? r.starters : []).map((q) => s(q, 60)).filter(Boolean).slice(0, 4), reply_time: s(r.reply_time, 60), mascot: r.mascot !== false,
  };
}

export type MedspaConfig = {
  treatments: MedspaTreatment[];
  providers: MedspaProvider[];
  gallery: MedspaGalleryItem[];
  credits: MedspaCredits;
  recall: MedspaRecall;
  /** Patient app: show treatment history + aftercare under "My care". */
  show_history: boolean;
  /** Patient app: let patients pick a provider when booking (display only until booking carries providers). */
  pick_provider: boolean;
  /** Shown on the "My care" tab when a patient has no treatments logged yet. */
  welcome_note: string;
  /** CP-190: the Shop tab (packages, skincare, gift cards). */
  shop: MedspaShop;
  /** CP-207: how "Book" works (scheduling links, call / text fallback). */
  booking: MedspaBooking;
  /** CP-325: the clinic's own Cherry application page. Set = the app offers Cherry on Home, the Shop and every treatment. Read it through cherryLink(). */
  cherry_url?: string;
  /** CP-332: the answer to "how do patients pay over time?" in App Builder → Shop. Read it through payPlan(). */
  pay_plan?: PayPlan;
  /** CP-241: the AI skin scan (Home → Educate yourself). Off for live clinics until the owner turns it on in App Builder. */
  skin_scan?: { enabled: boolean };
  /** CP-342: the Ask tab's person, greeting and starter questions. */
  ask?: MedspaAsk;
  /** CP-214: filled from the example clinic (lib/medspa-example). Example apps
   *  always show the example gift and use the demo checkout (no real charge). */
  example?: boolean;
};

/** CP-214: a mockup / example app: no real money, example gift always on. */
export function isExampleApp(b: { is_demo?: boolean | null; medspa_config?: unknown }): boolean {
  return !!b.is_demo || !!(b.medspa_config && typeof b.medspa_config === "object" && (b.medspa_config as { example?: boolean }).example);
}

export const MEDSPA_CATEGORIES = ["Injectables", "Skin", "Laser", "Body", "Wellness", "Consult"] as const;

export const DEFAULT_MEDSPA_CONFIG: MedspaConfig = {
  treatments: [],
  providers: [],
  gallery: [],
  credits: { enabled: false, monthly_credit_cents: 0, rollover_months: 2, note: "Credits apply to any treatment on the menu." },
  recall: {
    enabled: false,
    lead_days: 14,
    followup_days: 21,
    channel: "push",
    message_due: "{first_name}, your {treatment} is due around {due_date}. Book this week and we'll hold your usual time. {incentive}",
    message_followup: "{first_name}, it's been a bit since your {treatment}. Your results hold best on schedule — want us to find you a spot?",
    incentive: "",
  },
  show_history: true,
  pick_provider: true,
  welcome_note: "Your treatments, aftercare and due dates will show up here after your first visit.",
  shop: DEFAULT_MEDSPA_SHOP,
  booking: DEFAULT_MEDSPA_BOOKING,
};

/** Starter menu an owner can load with one tap, then edit. Recall windows are typical, not medical advice. */
export const MEDSPA_STARTER_TREATMENTS: Omit<MedspaTreatment, "id">[] = [
  { name: "Neurotoxin", category: "Injectables", recall_weeks: 12, duration_minutes: 30, price_cents: null, member_price_cents: null, description: "Smooths lines in the forehead, between the brows and around the eyes.", aftercare: ["Stay upright for 4 hours", "Skip workouts and alcohol today", "No facials or massage on the area for 24 hours", "Full results in 10–14 days"], image_url: null, is_active: true },
  { name: "Dermal filler", category: "Injectables", recall_weeks: 39, duration_minutes: 45, price_cents: null, member_price_cents: null, description: "Restores volume and shape in lips, cheeks and jawline.", aftercare: ["Ice 10 minutes on, 10 off for swelling", "Avoid pressure on the area for 48 hours", "Skip alcohol and heavy exercise for 24 hours", "Swelling settles in about 2 weeks"], image_url: null, is_active: true },
  { name: "Lip filler", category: "Injectables", recall_weeks: 26, duration_minutes: 45, price_cents: null, member_price_cents: null, description: "Shape and hydration for the lips.", aftercare: ["Ice gently today", "No straws, kissing or lip products for 24 hours", "Sleep with your head slightly raised tonight"], image_url: null, is_active: true },
  { name: "HydraFacial", category: "Skin", recall_weeks: 4, duration_minutes: 60, price_cents: null, member_price_cents: null, description: "Cleanse, extract and hydrate in one treatment.", aftercare: ["Skip makeup for the rest of the day", "No exfoliants or retinol for 48 hours", "SPF every morning"], image_url: null, is_active: true },
  { name: "Microneedling", category: "Skin", recall_weeks: 5, duration_minutes: 60, price_cents: null, member_price_cents: null, description: "Stimulates collagen for texture, scars and tone.", aftercare: ["Expect redness for 24–48 hours", "Only gentle cleanser and the serum we sent home for 3 days", "No sun, sweat or makeup for 24 hours"], image_url: null, is_active: true },
  { name: "Chemical peel", category: "Skin", recall_weeks: 4, duration_minutes: 30, price_cents: null, member_price_cents: null, description: "Resurfaces for brightness and even tone.", aftercare: ["Do not pick or peel flaking skin", "Moisturize and SPF daily", "No actives for 5–7 days"], image_url: null, is_active: true },
  { name: "Laser hair removal", category: "Laser", recall_weeks: 6, duration_minutes: 30, price_cents: null, member_price_cents: null, description: "A series of sessions, usually 6–8, spaced about 6 weeks apart.", aftercare: ["Keep the area out of the sun for 2 weeks", "Cool compress for any warmth", "Shave, never wax, between sessions"], image_url: null, is_active: true },
  { name: "IPL photofacial", category: "Laser", recall_weeks: 4, duration_minutes: 30, price_cents: null, member_price_cents: null, description: "Targets sun spots, redness and broken capillaries.", aftercare: ["Spots darken then flake over 7–10 days", "No sun or tanning for 2 weeks", "SPF 30+ daily"], image_url: null, is_active: true },
  { name: "Consultation", category: "Consult", recall_weeks: null, duration_minutes: 30, price_cents: 0, member_price_cents: null, description: "Meet your provider and build a treatment plan.", aftercare: [], image_url: null, is_active: true },
];

export const RECALL_TOKENS = ["{first_name}", "{treatment}", "{practice}", "{due_date}", "{incentive}"] as const;

/** Merge whatever is in the column over the defaults so old rows never break the UI. */
export function readMedspaConfig(raw: unknown): MedspaConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<MedspaConfig>;
  return {
    ...DEFAULT_MEDSPA_CONFIG,
    ...r,
    treatments: Array.isArray(r.treatments) ? r.treatments : [],
    providers: Array.isArray(r.providers) ? r.providers : [],
    gallery: Array.isArray(r.gallery) ? r.gallery : [],
    credits: { ...DEFAULT_MEDSPA_CONFIG.credits, ...(r.credits ?? {}) },
    recall: { ...DEFAULT_MEDSPA_CONFIG.recall, ...(r.recall ?? {}) },
    shop: {
      ...DEFAULT_MEDSPA_SHOP, ...(r.shop ?? {}),
      items: Array.isArray(r.shop?.items) ? r.shop!.items : [],
      financing: { ...DEFAULT_MEDSPA_SHOP.financing, ...(r.shop?.financing ?? {}) },
    },
    booking: { ...DEFAULT_MEDSPA_BOOKING, ...(r.booking ?? {}) },
  };
}

export function newId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

/* ───────────── due-date math ───────────── */

export type TreatmentLogRow = {
  id: string;
  business_id: string;
  user_id: string;
  treatment_id: string;
  treatment_name: string;
  provider_id: string | null;
  provider_name: string | null;
  recall_weeks: number | null;
  performed_at: string;
  notes: string | null;
  credit_used_cents: number;
  created_at?: string;
};

export function dueDateFor(row: Pick<TreatmentLogRow, "performed_at" | "recall_weeks">): Date | null {
  if (!row.recall_weeks) return null;
  return new Date(new Date(row.performed_at).getTime() + row.recall_weeks * 7 * 86_400_000);
}

export type DueState = { tone: "fresh" | "soon" | "due" | "overdue"; label: string; days: number };

/** "Due in 3 weeks" / "Due this week" / "Due now" / "2 weeks overdue". */
export function describeDue(due: Date, now = new Date()): DueState {
  const days = Math.round((due.getTime() - now.getTime()) / 86_400_000);
  if (days > 21) return { tone: "fresh", label: `Due in ${Math.round(days / 7)} weeks`, days };
  if (days > 7) return { tone: "soon", label: `Due in ${days} days`, days };
  if (days >= 0) return { tone: "due", label: days === 0 ? "Due today" : "Due this week", days };
  const w = Math.round(-days / 7);
  return { tone: "overdue", label: w < 1 ? `${-days} days overdue` : `${w} week${w === 1 ? "" : "s"} overdue`, days };
}

/** The most useful upcoming item per treatment: latest log row for each treatment with a recall. */
export function nextDue(rows: TreatmentLogRow[]): { row: TreatmentLogRow; due: Date; state: DueState }[] {
  const latest = new Map<string, TreatmentLogRow>();
  for (const r of rows) {
    const cur = latest.get(r.treatment_id);
    if (!cur || new Date(r.performed_at) > new Date(cur.performed_at)) latest.set(r.treatment_id, r);
  }
  return [...latest.values()]
    .map((row) => { const due = dueDateFor(row); return due ? { row, due, state: describeDue(due) } : null; })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.due.getTime() - b.due.getTime());
}

/** Pure: the reminders to show, soonest first. Something due long ago (over half a year) is dropped; with nothing due it's just the last visit. */
export function pickReminders(rows: TreatmentLogRow[], now = Date.now()): { row: TreatmentLogRow; due: Date | null }[] {
  const due = nextDue(rows).filter((d) => d.due.getTime() > now - 26 * 7 * 86_400_000).slice(0, 4).map((d) => ({ row: d.row, due: d.due }));
  if (due.length) return due;
  const last = [...rows].sort((a, b) => +new Date(b.performed_at) - +new Date(a.performed_at))[0];
  return last ? [{ row: last, due: null }] : [];
}

export function fillTemplate(tpl: string, v: { first_name: string; treatment: string; practice: string; due_date: string; incentive: string }) {
  return tpl
    .replace(/\{first_name\}/g, v.first_name).replace(/\{treatment\}/g, v.treatment)
    .replace(/\{practice\}/g, v.practice).replace(/\{due_date\}/g, v.due_date)
    .replace(/\{incentive\}/g, v.incentive).replace(/\s{2,}/g, " ").trim();
}

/* ───────────── credits (estimated; no ledger yet) ───────────── */

export type CreditEstimate = { balance_cents: number; earned_cents: number; used_cents: number; months: number; next_credit_on: Date | null };

/**
 * Months paid × monthly credit, capped by rollover, minus credits used on
 * logged treatments. `paidSince` is business_memberships.membership_paid_at.
 */
export function estimateCredits(cfg: MedspaCredits, paidSince: string | null, status: string | null, rows: TreatmentLogRow[], now = new Date()): CreditEstimate | null {
  if (!cfg.enabled || cfg.monthly_credit_cents <= 0) return null;
  if (status !== "paid" || !paidSince) return { balance_cents: 0, earned_cents: 0, used_cents: 0, months: 0, next_credit_on: null };
  const start = new Date(paidSince);
  const months = Math.max(1, Math.floor((now.getTime() - start.getTime()) / (30.44 * 86_400_000)) + 1);
  const bankable = Math.min(months, cfg.rollover_months + 1);
  const used = rows.reduce((s, r) => s + (r.credit_used_cents || 0), 0);
  const earned = bankable * cfg.monthly_credit_cents;
  const next = new Date(start); next.setMonth(start.getMonth() + months);
  return { balance_cents: Math.max(0, earned - used), earned_cents: earned, used_cents: used, months, next_credit_on: next };
}

export function cents(n: number | null | undefined) {
  if (n == null) return "";
  return `$${(n / 100).toLocaleString(undefined, { maximumFractionDigits: n % 100 ? 2 : 0 })}`;
}

export function weeksLabel(w: number | null) {
  if (!w) return "No recall";
  if (w >= 8) { const m = Math.round(w / 4.33); return `Every ${m} month${m === 1 ? "" : "s"}`; }
  return `Every ${w} weeks`;
}
