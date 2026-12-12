/**
 * CP-295 · Client onboarding (admin dashboard → Onboarding).
 *
 * Onboarding happens on calls, so it lives here on the desktop admin, not in the Atlas Team
 * phone app (that app is for chat and content once a clinic is set up). The data is the
 * CP-294 hub: hub_clients / hub_steps plus signals read live by hub_clinics().
 *
 * The step KEYS must match the hub_steps check constraint in
 * db/history/checkpoint-294-team-hub/cp294_team_hub.sql, and apps/medspa/lib/team-hub.ts
 * (which only uses them to tell "onboarding" from "live").
 *
 * Shape of the process, from how Dermis runs it (Asana + calls) minus the weak spots:
 * the call is booked FOR the client while still on the sales call (no booking link), the
 * owner sets their own password from an invite link (no made-up password written in a task),
 * and the group chat is the Atlas Team app (no WhatsApp group to build by hand).
 */

export type StepKey =
  | "paid" | "kickoff" | "signed_in" | "payouts" | "treatments" | "booking" | "welcome"
  | "rewards" | "gifts" | "review" | "first_patient" | "day7" | "day30";

export const STAGES = ["On the sales call", "On the onboarding call", "Atlas builds", "First 30 days"] as const;
export type Stage = (typeof STAGES)[number];

/** What a step's "Do it" button does. The board wires each one up. */
export type StepAction = "payment_link" | "book_call" | "invite_owner" | "open_desk" | "open_chat" | "open_app";

export type Step = {
  key: StepKey;
  stage: Stage;
  title: string;
  /** Where it ticks itself from; null = someone at Atlas ticks it. */
  auto: string | null;
  /** The procedure, as short plain steps. */
  how: string[];
  action?: StepAction;
};

export const STEPS: Step[] = [
  {
    key: "paid", stage: "On the sales call", title: "Payment received", auto: "Stripe", action: "payment_link",
    how: [
      "Still on the sales call, make this clinic's payment link and text or email it to the owner.",
      "Stay on while they pay. This ticks itself when Stripe confirms, and the clinic joins the Atlas Team app.",
      "Custom price or a deal? Use a promo code at checkout instead of a different link.",
    ],
  },
  {
    key: "kickoff", stage: "On the sales call", title: "Onboarding call booked", auto: "Booking", action: "book_call",
    how: [
      "Book it for them before you hang up. Don't send a booking link.",
      "Ask which day works, pick the time with them, and enter their name and email.",
      "They get the calendar invite with the video link. Plan 45 minutes.",
    ],
  },
  {
    key: "signed_in", stage: "On the onboarding call", title: "Owner account set up", auto: "Sign-in", action: "invite_owner",
    how: [
      "Make an invite link for the owner's email and send it to them on the call.",
      "They open it and choose their own password. Ask them to save it in their phone.",
      "Never make up a password for them, and never write one in a note, chat or task.",
      "Ticks itself the first time they sign in.",
    ],
  },
  {
    key: "payouts", stage: "On the onboarding call", title: "Stripe payouts connected", auto: "Stripe", action: "open_desk",
    how: [
      "Owner shares their screen and opens Front desk, then Payments, then Connect Stripe.",
      "They fill in their business and bank details in Stripe. Stay on until it says connected.",
      "Without this they can't get paid for what patients buy in the app.",
    ],
  },
  {
    key: "treatments", stage: "On the onboarding call", title: "Treatments and prices in", auto: "Desk", action: "open_desk",
    how: [
      "Ask for the full treatment list with prices, or import it from their website in the desk.",
      "Check the names match what patients say (\"Botox\", not \"neurotoxin 20u\").",
    ],
  },
  {
    key: "booking", stage: "On the onboarding call", title: "Booking link set", auto: "Desk", action: "open_desk",
    how: ["Paste the link they already use (Vagaro, Boulevard, Mindbody, their site) into the desk."],
  },
  {
    key: "welcome", stage: "On the onboarding call", title: "Team added and welcomed in the chat", auto: "Chat", action: "open_chat",
    how: [
      "Ask the owner to add their front desk under Front desk, then Team. Each person gets their own login.",
      "Send the welcome message in their Atlas Team chat. No login details go in the chat.",
      "Ticks itself when someone at Atlas sends the first chat message.",
    ],
  },
  {
    key: "rewards", stage: "Atlas builds", title: "Rewards set up", auto: "Desk", action: "open_desk",
    how: ["Points per visit and two or three rewards that match their prices."],
  },
  {
    key: "gifts", stage: "Atlas builds", title: "Automatic gifts on", auto: "Desk", action: "open_desk",
    how: ["Turn on birthday, win-back and due-date gifts. Tune the amounts to their margins."],
  },
  {
    key: "review", stage: "Atlas builds", title: "App checked by Atlas", auto: null, action: "open_app",
    how: [
      "Open their app on a phone: icon, colors, treatments, booking button, gifts.",
      "Fix anything off, send them a screenshot in the chat, then tick this.",
    ],
  },
  {
    key: "first_patient", stage: "First 30 days", title: "First patient joined", auto: "App",
    how: ["The front desk shows the QR at checkout. Ticks itself when the first real patient joins."],
  },
  {
    key: "day7", stage: "First 30 days", title: "Day 7 check-in", auto: null, action: "open_chat",
    how: ["Ask how patients are finding it, share the first numbers, fix what's blocking sign-ups."],
  },
  {
    key: "day30", stage: "First 30 days", title: "Day 30 results review", auto: null,
    how: ["10-minute call: patients joined, gifts redeemed, money through the app. Set the next goal."],
  },
];

export const ONBOARD_CALL_MINUTES = 45;

/** One clinic as hub_clinics() returns it (only the fields the board reads). */
export type OnbClinic = {
  id: string;
  slug: string;
  name: string;
  icon_url: string | null;
  is_client: boolean;
  added_at: string | null;
  kickoff_at: string | null;
  lead_user_id: string | null;
  lead_name: string | null;
  marks: Partial<Record<StepKey, string>>;
  signals: Partial<Record<StepKey, boolean>>;
  staff_seen_at: string | null;
  patients: number;
  billing_status: string | null;
  last_at: string | null;
  last_from_atlas: boolean | null;
};
export type OnbHome = { atlas: boolean; me: string; name: string; clinics: OnbClinic[] };
export type StepState = Step & { done: boolean; byHand: boolean; at: string | null };
export type Addable = { id: string; slug: string; name: string; icon_url: string | null };
export type Contact = { name: string; email: string; phone: string };
export type SlotsReply = { live: boolean; tz: string; minutes: number; slots: string[]; contact: Contact | null };
export type BookReply = { ok: true; kickoff_at: string; calendar: boolean; meetUrl: string | null } | { ok: false; error: string };

export function progress(c: OnbClinic): StepState[] {
  return STEPS.map((s) => {
    const mark = c.marks?.[s.key] ?? null;
    const auto = !!(s.auto && c.signals?.[s.key]);
    return { ...s, done: !!mark || auto, byHand: !!mark, at: mark };
  });
}
export const nextStep = (st: StepState[]) => st.find((s) => !s.done) ?? null;
/** The stage of the first open step; "Live" once every step is done. */
export const stageOf = (st: StepState[]): Stage | "Live" => nextStep(st)?.stage ?? "Live";
export const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : 0);

// ── Onboarding-call slots (45 min) — the demo-call hours, Google free/busy subtracted ─────────

/** Open 45-minute starts for the next `days` days. Same weekly hours as demo calls (lib/landing/availability). */
export function onboardingSlots(
  busy: Array<{ start: number; end: number }>,
  opts: { now?: Date; days?: number; candidate: (y: number, m: number, d: number) => Date[]; dayKey: (d: Date) => string; bufferMin?: number },
): Date[] {
  const now = opts.now ?? new Date();
  const buf = (opts.bufferMin ?? 10) * 60_000;
  const out: Date[] = [];
  for (let i = 0; i <= (opts.days ?? 14); i++) {
    const k = opts.dayKey(new Date(now.getTime() + i * 86_400_000));
    for (const s of opts.candidate(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10))) {
      const a = s.getTime() - buf, b = s.getTime() + ONBOARD_CALL_MINUTES * 60_000 + buf;
      if (s.getTime() < now.getTime() + 2 * 3600_000) continue;
      if (!busy.some((x) => x.start < b && x.end > a)) out.push(s);
    }
  }
  return out;
}
