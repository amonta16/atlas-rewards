/**
 * CP-294 · Atlas Team hub: client onboarding checklist + one group chat per clinic.
 *
 * Data comes from the hub_* RPCs (db/history/checkpoint-294-team-hub). Most checklist steps
 * tick themselves from live data (Stripe billing, desk setup, sign-ins, first patient); Atlas
 * ticks the judgment steps by hand. `demoHubApi()` keeps everything in memory for /team/demo.
 */
import { createClient } from "@atlas/core/supabase/client";

export type StepKey =
  | "paid" | "welcome" | "kickoff" | "signed_in" | "treatments" | "booking" | "rewards"
  | "gifts" | "payouts" | "review" | "first_patient" | "day7" | "day30";

export type Stage = "New" | "Kickoff" | "Account" | "Building" | "Review" | "First 30 days" | "Active";
export const STAGES: Stage[] = ["New", "Kickoff", "Account", "Building", "Review", "First 30 days", "Active"];

export type StepDef = {
  key: StepKey; stage: Exclude<Stage, "Active">;
  /** Atlas wording. */ title: string;
  /** What the clinic sees. */ clinic: string;
  /** Where it ticks itself from; null = Atlas ticks it. */ auto: string | null;
};

export const STEPS: StepDef[] = [
  { key: "paid", stage: "New", title: "Payment received", clinic: "You're in. Welcome to Atlas", auto: "Stripe" },
  { key: "welcome", stage: "New", title: "Welcome message sent", clinic: "Say hi to your Atlas team", auto: "Chat" },
  { key: "kickoff", stage: "Kickoff", title: "Kickoff call booked", clinic: "Book your kickoff call", auto: "Kickoff time set" },
  { key: "signed_in", stage: "Account", title: "Owner signed in with their own password", clinic: "Sign in and set your password", auto: "Sign-in" },
  { key: "treatments", stage: "Building", title: "Treatments checked", clinic: "Check your treatments", auto: "Desk" },
  { key: "booking", stage: "Building", title: "Booking connected", clinic: "Connect your booking", auto: "Desk" },
  { key: "rewards", stage: "Building", title: "Rewards picked", clinic: "Pick your rewards", auto: "Desk" },
  { key: "gifts", stage: "Building", title: "Automatic follow-up on", clinic: "Turn on automatic gifts", auto: "Desk" },
  { key: "payouts", stage: "Building", title: "Payouts connected (Stripe verifies the business)", clinic: "Set up payouts to your bank", auto: "Stripe" },
  { key: "review", stage: "Review", title: "Atlas review: the app looks right", clinic: "Atlas checks your app", auto: null },
  { key: "first_patient", stage: "First 30 days", title: "First patient joined", clinic: "Your first patient joins", auto: "App" },
  { key: "day7", stage: "First 30 days", title: "Day 7 check-in", clinic: "Week 1 check-in", auto: null },
  { key: "day30", stage: "First 30 days", title: "Day 30 results review", clinic: "Day 30 results review", auto: null },
];

export type HubClinic = {
  id: string; slug: string; name: string; icon_url: string | null;
  is_client: boolean; added_at: string | null; kickoff_at: string | null;
  lead_user_id: string | null; lead_name: string | null;
  marks: Partial<Record<StepKey, string>>;
  signals: Partial<Record<StepKey, boolean>>;
  staff_seen_at: string | null; patients: number; patients_30d: number;
  billing_status: string | null;
  last_at: string | null; last_body: string | null; last_kind: "chat" | "note" | null;
  last_from_atlas: boolean | null; last_author: string | null;
  unread: number; my_role: string | null;
};
export type HubHome = { atlas: boolean; me: string; name: string; clinics: HubClinic[] };
export type HubMsg = { id: string; kind: "chat" | "note"; body: string; created_at: string; author_id: string | null; author_name: string | null; from_atlas: boolean; mine: boolean };
export type Addable = { id: string; slug: string; name: string; icon_url: string | null };

export type StepState = StepDef & { done: boolean; byHand: boolean };

export function progress(c: HubClinic): StepState[] {
  return STEPS.map((s) => {
    const byHand = !!c.marks[s.key];
    return { ...s, byHand, done: byHand || (!!s.auto && !!c.signals[s.key]) };
  });
}
export function stageOf(steps: StepState[]): Stage {
  return steps.find((s) => !s.done)?.stage ?? "Active";
}
export function nextStep(steps: StepState[]): StepState | null {
  return steps.find((s) => !s.done) ?? null;
}

/** The clinic wrote last and Atlas hasn't answered. */
export const waitingOnAtlas = (c: HubClinic) => c.last_kind === "chat" && c.last_from_atlas === false && !!c.last_at;

const days = (iso: string | null, now = Date.now()) => (iso ? (now - new Date(iso).getTime()) / 86_400_000 : Infinity);

/** 0–100 from desk use, new patients, our reply time and billing. Plain rules, shown next to the score. */
export function health(c: HubClinic, now = Date.now()): { score: number; notes: string[] } {
  const notes: string[] = [];
  let score = 0;
  if (c.billing_status === "past_due" || c.billing_status === "unpaid") notes.push("Card payment failed");
  else if (c.billing_status === "canceled") notes.push("Subscription canceled");
  else score += 20;
  const seen = days(c.staff_seen_at, now);
  if (seen <= 3) score += 35; else if (seen <= 10) { score += 20; notes.push(`No desk sign-in for ${Math.floor(seen)} days`); }
  else notes.push(c.staff_seen_at ? `No desk sign-in for ${Math.floor(seen)} days` : "Nobody at the clinic has signed in yet");
  if (c.patients_30d >= 10) score += 25; else if (c.patients_30d >= 1) { score += 15; notes.push(`${c.patients_30d} new patient${c.patients_30d === 1 ? "" : "s"} this month`); }
  else notes.push("No new patients this month");
  const wait = waitingOnAtlas(c) ? days(c.last_at, now) * 24 : 0;
  if (wait < 4) score += 20; else if (wait < 24) { score += 10; notes.push(`Waiting on our reply ${Math.floor(wait)}h`); } else notes.push(`Waiting on our reply ${Math.floor(wait / 24)}d`);
  return { score, notes };
}
/** Health only means something once the app is live; launching clinics are judged by their checklist. */
export const isLive = (stage: Stage) => stage === "First 30 days" || stage === "Active";
export const healthTone = (s: number) => (s >= 75 ? "good" : s >= 50 ? "watch" : "risk") as "good" | "watch" | "risk";

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const s = (now - new Date(iso).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const d = new Date(iso);
  if (s < 6 * 86400) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Blocks the "password in a task" habit: chat is not a place for passwords. */
export const looksLikePassword = (t: string) => /\b(pass(word|code)?|pwd)\b\s*(is|:|=)/i.test(t);

export type HubApi = {
  demo: boolean;
  home(): Promise<HubHome>;
  thread(businessId: string): Promise<HubMsg[]>;
  send(businessId: string, body: string, kind: "chat" | "note"): Promise<void>;
  markRead(businessId: string): Promise<void>;
  setStep(businessId: string, step: StepKey, done: boolean): Promise<void>;
  setKickoff(businessId: string, at: string | null): Promise<void>;
  setLead(businessId: string, userId: string | null): Promise<void>;
  addable(): Promise<Addable[]>;
  addClient(businessId: string): Promise<void>;
  archive(businessId: string): Promise<void>;
  /** Calls back with the business id whenever a message lands. Returns an unsubscribe. */
  subscribe(cb: (businessId: string) => void): () => void;
};

function fail(e: { message: string } | null) { if (e) throw new Error(e.message); }

export function liveHubApi(): HubApi {
  const sb = createClient();
  return {
    demo: false,
    async home() { const { data, error } = await sb.rpc("hub_clinics"); fail(error); return data as HubHome; },
    async thread(id) { const { data, error } = await sb.rpc("hub_thread", { p_business_id: id, p_limit: 150 }); fail(error); return (data ?? []) as HubMsg[]; },
    async send(id, body, kind) { const { error } = await sb.rpc("hub_send", { p_business_id: id, p_body: body, p_kind: kind }); fail(error); },
    async markRead(id) { const { error } = await sb.rpc("hub_mark_read", { p_business_id: id }); fail(error); },
    async setStep(id, step, done) { const { error } = await sb.rpc("hub_set_step", { p_business_id: id, p_step: step, p_done: done }); fail(error); },
    async setKickoff(id, at) { const { error } = await sb.rpc("hub_set_kickoff", { p_business_id: id, p_at: at }); fail(error); },
    async setLead(id, user) { const { error } = await sb.rpc("hub_set_lead", { p_business_id: id, p_user: user }); fail(error); },
    async addable() { const { data, error } = await sb.rpc("hub_addable"); fail(error); return (data ?? []) as Addable[]; },
    async addClient(id) { const { error } = await sb.rpc("hub_add_client", { p_business_id: id }); fail(error); },
    async archive(id) { const { error } = await sb.rpc("hub_archive_client", { p_business_id: id }); fail(error); },
    subscribe(cb) {
      const ch = sb.channel(`hub-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "hub_messages" }, (p) => {
          const id = (p.new as { business_id?: string }).business_id; if (id) cb(id);
        })
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
  };
}

/* ── demo: sample clinics kept in memory (one copy per page load) ─────────────────────────── */
const H = 3_600_000, D = 24 * H;
type DemoState = { home: HubHome; msgs: Record<string, HubMsg[]>; addable: Addable[]; subs: Set<(id: string) => void> };
let demoState: DemoState | null = null;

function seed(asClinic: boolean): DemoState {
  const now = Date.now();
  const iso = (ms: number) => new Date(now - ms).toISOString();
  const all = (keys: StepKey[]) => Object.fromEntries(keys.map((k) => [k, true])) as Partial<Record<StepKey, boolean>>;
  const base = { icon_url: null, is_client: true, lead_user_id: "andrew", my_role: null, last_kind: "chat" as const, billing_status: "active", unread: 0 };
  const clinics: HubClinic[] = [
    { ...base, id: "willow", slug: "demo", name: "Willow Med Spa", added_at: iso(16 * D), kickoff_at: iso(14 * D), lead_name: "Andrew", marks: { review: iso(9 * D) },
      signals: all(["paid", "welcome", "kickoff", "signed_in", "treatments", "booking", "rewards", "gifts", "payouts", "first_patient"]),
      staff_seen_at: iso(6 * D), patients: 38, patients_30d: 6, last_at: iso(2 * H), last_body: "Quick one: can we change the birthday gift to $25 off?", last_from_atlas: false, last_author: "Dana", unread: 1 },
    { ...base, id: "laguna", slug: "demo", name: "Laguna Skin Studio", added_at: iso(1 * D), kickoff_at: new Date(now + 18 * H).toISOString(), lead_name: "Francisco", lead_user_id: "francisco", marks: {},
      signals: all(["paid", "welcome", "kickoff"]), staff_seen_at: null, patients: 0, patients_30d: 0, last_at: iso(25 * 60_000), last_body: "Should my manager join the call too?", last_from_atlas: false, last_author: "Priya", unread: 1 },
    { ...base, id: "cedar", slug: "demo", name: "Cedar & Sage Aesthetics", added_at: iso(6 * D), kickoff_at: iso(4 * D), lead_name: "Francisco", lead_user_id: "francisco", marks: {},
      signals: all(["paid", "welcome", "kickoff", "signed_in", "treatments", "booking", "rewards"]), staff_seen_at: iso(1 * D), patients: 0, patients_30d: 0, last_at: iso(18 * H), last_body: "Will do tonight after close!", last_from_atlas: false, last_author: "Lena" },
    { ...base, id: "halo", slug: "demo", name: "Halo Skin Bar", added_at: iso(70 * D), kickoff_at: iso(68 * D), lead_name: "Andrew", billing_status: "past_due",
      marks: { review: iso(60 * D), day7: iso(55 * D), day30: iso(40 * D) }, signals: all(["paid", "welcome", "kickoff", "signed_in", "treatments", "booking", "rewards", "gifts", "payouts", "first_patient"]),
      staff_seen_at: iso(12 * D), patients: 31, patients_30d: 0, last_at: iso(2 * D), last_body: "Here's a secure link to update your card.", last_from_atlas: true, last_author: "Andrew", last_kind: "chat" },
    { ...base, id: "north", slug: "demo", name: "Northgate Med Spa", added_at: iso(9 * D), kickoff_at: iso(7 * D), lead_name: "Andrew", marks: {},
      signals: all(["paid", "welcome", "kickoff", "signed_in", "treatments", "booking", "rewards", "gifts", "payouts"]), staff_seen_at: iso(3 * H), patients: 0, patients_30d: 0,
      last_at: iso(3 * H), last_body: "Looks great, Chris. I'll review this afternoon.", last_from_atlas: true, last_author: "Andrew" },
    { ...base, id: "bluebell", slug: "demo", name: "Bluebell Aesthetics", added_at: iso(120 * D), kickoff_at: iso(118 * D), lead_name: "Andrew",
      marks: { review: iso(110 * D), day7: iso(105 * D), day30: iso(90 * D) }, signals: all(["paid", "welcome", "kickoff", "signed_in", "treatments", "booking", "rewards", "gifts", "payouts", "first_patient"]),
      staff_seen_at: iso(5 * H), patients: 212, patients_30d: 34, last_at: iso(4 * D), last_body: "I'll send December's numbers on the 1st.", last_from_atlas: true, last_author: "Andrew" },
  ];
  const m = (id: string, ago: number, who: string, atlas: boolean, body: string, kind: "chat" | "note" = "chat", mine = false): HubMsg =>
    ({ id: `${id}-${ago}`, kind, body, created_at: iso(ago), author_id: who, author_name: who, from_atlas: atlas, mine });
  const msgs: Record<string, HubMsg[]> = {
    willow: [
      m("w", 9 * D, "Andrew", true, "Hi Dana, your app is live! Patients can join from the QR at the front desk. I'll check in after your first week.", "chat", !asClinic),
      m("w", 6 * D, "Dana", false, "So far so good, 12 people joined on day one!", "chat", asClinic),
      m("w", 3 * D, "Francisco", true, "Desk sign-ins dropped this week. Dana said they're short-staffed in December, so keep the check-in short.", "note"),
      m("w", 2 * H + 60_000, "Maya", false, "Hi! I'm the front desk. Do patients get points when they check in with the QR?", "chat"),
      m("w", 2 * H, "Dana", false, "Quick one: can we change the birthday gift to $25 off instead of a free add-on?", "chat", asClinic),
    ],
    laguna: [
      m("l", 1 * D, "Francisco", true, "Welcome to Atlas, Priya! Your kickoff is tomorrow. Have your treatment menu and booking link handy."),
      m("l", 25 * 60_000, "Priya", false, "Perfect. Should my manager join the call too? She runs the front desk most days."),
    ],
    cedar: [
      m("c", 19 * H, "Francisco", true, "Lena, last step before we review: connect payouts so memberships pay out to your bank. About 5 minutes with Stripe."),
      m("c", 18 * H, "Lena", false, "Will do tonight after close!"),
    ],
    halo: [
      m("h", 3 * D, "Andrew", true, "No desk sign-in for 12 days. Call Marco, don't just message. Bring the November results.", "note", !asClinic),
      m("h", 2 * D, "Andrew", true, "Hi Marco, your card didn't go through for December. Here's a secure link to update your card.", "chat", !asClinic),
    ],
    north: [
      m("n", 4 * H, "Chris", false, "I think everything is in. Let me know if the photos look ok."),
      m("n", 3 * H, "Andrew", true, "Looks great, Chris. I'll review this afternoon.", "chat", !asClinic),
    ],
    bluebell: [
      m("b", 4 * D + H, "Sam", false, "The team loves the review rewards!"),
      m("b", 4 * D, "Andrew", true, "I'll send December's numbers on the 1st.", "chat", !asClinic),
    ],
  };
  let list = clinics;
  if (asClinic) {
    list = clinics.filter((c) => c.id === "willow").map((c) => ({ ...c, billing_status: null, my_role: "business_manager", unread: 1, last_body: "Hi! I'm the front desk. Do patients get points…", last_author: "Maya" }));
    for (const k of Object.keys(msgs)) msgs[k] = msgs[k].filter((x) => x.kind === "chat");
  }
  return {
    home: { atlas: !asClinic, me: asClinic ? "Dana" : "Andrew", name: asClinic ? "Dana" : "Andrew", clinics: list },
    msgs,
    addable: [{ id: "marisol", slug: "demo", name: "Marisol Skin & Laser", icon_url: null }, { id: "fern", slug: "demo", name: "Fernwood Aesthetics", icon_url: null }],
    subs: new Set(),
  };
}

export function demoHubApi(asClinic = false): HubApi {
  if (!demoState || demoState.home.atlas === asClinic) demoState = seed(asClinic);
  const st = demoState;
  const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const find = (id: string) => st.home.clinics.find((c) => c.id === id)!;
  const emit = (id: string) => st.subs.forEach((f) => f(id));
  const wait = () => new Promise((r) => setTimeout(r, 120));
  return {
    demo: true,
    async home() { await wait(); return clone(st.home); },
    async thread(id) { await wait(); return clone(st.msgs[id] ?? []); },
    async send(id, body, kind) {
      const me = st.home.name, c = find(id), at = new Date().toISOString();
      (st.msgs[id] ??= []).push({ id: `x${Date.now()}`, kind, body, created_at: at, author_id: me, author_name: me, from_atlas: st.home.atlas, mine: true });
      if (kind === "chat") Object.assign(c, { last_at: at, last_body: body, last_kind: "chat", last_from_atlas: st.home.atlas, last_author: me });
      if (kind === "chat" && st.home.atlas) c.signals.welcome = true;
      emit(id);
      if (kind === "chat") setTimeout(() => {
        const who = st.home.atlas ? (id === "willow" ? "Dana" : "The clinic") : "Andrew";
        const t = new Date().toISOString();
        const reply = st.home.atlas ? "Got it, thank you!" : "Thanks Dana! On it, I'll reply here in a few minutes.";
        st.msgs[id].push({ id: `r${Date.now()}`, kind: "chat", body: reply, created_at: t, author_id: who, author_name: who, from_atlas: !st.home.atlas, mine: false });
        Object.assign(c, { last_at: t, last_body: reply, last_from_atlas: !st.home.atlas, last_author: who, unread: c.unread + 1 });
        emit(id);
      }, 3500);
    },
    async markRead(id) { find(id).unread = 0; },
    async setStep(id, step, done) { await wait(); const c = find(id); if (done) c.marks[step] = new Date().toISOString(); else delete c.marks[step]; },
    async setKickoff(id, at) { await wait(); const c = find(id); c.kickoff_at = at; c.signals.kickoff = !!at; },
    async setLead(id, user) { await wait(); const c = find(id); c.lead_user_id = user; c.lead_name = user ? st.home.name : null; },
    async addable() { await wait(); return clone(st.addable); },
    async addClient(id) {
      await wait();
      const a = st.addable.find((x) => x.id === id); if (!a) return;
      st.addable = st.addable.filter((x) => x.id !== id);
      st.home.clinics.unshift({ id: a.id, slug: a.slug, name: a.name, icon_url: null, is_client: true, added_at: new Date().toISOString(), kickoff_at: null, lead_user_id: "andrew", lead_name: st.home.name,
        marks: {}, signals: { paid: true }, staff_seen_at: null, patients: 0, patients_30d: 0, billing_status: "active", last_at: null, last_body: null, last_kind: null, last_from_atlas: null, last_author: null, unread: 0, my_role: null });
      st.msgs[a.id] = [];
    },
    async archive(id) { await wait(); st.home.clinics = st.home.clinics.filter((c) => c.id !== id); },
    subscribe(cb) { st.subs.add(cb); return () => { st.subs.delete(cb); }; },
  };
}
