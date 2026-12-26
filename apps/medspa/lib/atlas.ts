/**
 * CP-326 · What Atlas suggests, worked out from the clinic's own rows. No model, no network, no
 * invented numbers: every "why" is something counted here, and a list that didn't load is `null`
 * (he says he couldn't check) rather than empty (he says there's nobody).
 *
 *   buildWho      who's due and not booked, then who has gone quiet → a text the staff member sends
 *   buildOffers   gaps in the clinic's offers → a draft in the normal offer editor
 *   buildContent  the week's four posts, mixed for the clinic's stage → caption, shot list and a picture to approve
 *
 * He only drafts. Sending, saving and posting are always a person's tap.
 */
import type { DeskOffer, DueRow, GiftOffer, InactivePatient } from "./desk-types";
import { canPromote, claimIn } from "./atlas-claims";
import { avoided, DEFAULT_BRAND, pillarsFor, POST_DAYS, stageFrom, type Brand, type Pillar } from "./atlas-brand";

const DAY = 864e5;

export type AtlasTreatment = { id: string; name: string; recall_weeks: number | null; category?: string | null; duration_minutes?: number | null; image_url?: string | null };
export type AtlasClinic = {
  name: string; treatments: AtlasTreatment[]; providers: { id: string; name: string }[];
  offersOn: boolean; pointsPerDollar: number;
};
export type AtlasData = {
  due: DueRow[] | null; quiet: InactivePatient[] | null; patients: number | null;
  offers: DeskOffer[] | null; gifts: GiftOffer[] | null;
  /** Check-ins per weekday over the last 8 weeks, Monday first (managers only). */
  weekdays: number[] | null;
};

const firstName = (n: string | null) => (n ?? "").trim().split(/\s+/)[0] ?? "";
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shortDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/* ───────────── who's due ───────────── */

/** The one text for a patient who's due (Patients due and Atlas both use it). Staff send it from their own phone. */
export const dueText = (r: { full_name: string | null; treatment_name: string }, clinic: string) =>
  `Hi${firstName(r.full_name) ? ` ${firstName(r.full_name)}` : ""}! It's about time for your next ${r.treatment_name} at ${clinic}. Want us to find you a time?`;
export const quietText = (r: { full_name: string | null }, clinic: string) =>
  `Hi${firstName(r.full_name) ? ` ${firstName(r.full_name)}` : ""}! It's been a while since we saw you at ${clinic}. Would you like us to find you a time?`;
export const smsHref = (phone: string, body: string) => `sms:${phone}?body=${encodeURIComponent(body)}`;

/** Due now or within a week, and not already booked: the ones worth a message today. */
export const dueNow = (rows: DueRow[], now = Date.now()) =>
  rows.filter((r) => !r.has_upcoming_booking && new Date(r.due_at).getTime() <= now + 7 * DAY)
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());

export type WhoRow = {
  key: string; membership_id: string; name: string | null; phone: string | null; email: string | null;
  tone: "overdue" | "soon" | "quiet"; reason: string; text: string; due?: DueRow;
};
export type Gap = { title: string; body: string; action?: "share" | "recall" | "checkin" };
export type Who = { due: WhoRow[]; quiet: WhoRow[]; say: string; gap: Gap | null };

export function buildWho(d: AtlasData, c: AtlasClinic, now = Date.now()): Who {
  // One line per person: someone due for two treatments gets one message, about the one due first.
  const seen = new Set<string>();
  const due = (d.due ? dueNow(d.due, now) : []).filter((r) => !seen.has(r.membership_id) && seen.add(r.membership_id)).map((r): WhoRow => {
    const days = Math.floor((now - new Date(r.due_at).getTime()) / DAY);
    return {
      key: `due-${r.membership_id}`, membership_id: r.membership_id, name: r.full_name, phone: r.phone, email: r.email, due: r,
      tone: days >= 1 ? "overdue" : "soon",
      reason: `${r.treatment_name} · ${days >= 14 ? `${Math.floor(days / 7)} weeks overdue` : days >= 1 ? `${count(days, "day")} overdue` : days === 0 ? "due today" : `due ${shortDay(new Date(r.due_at))}`}`,
      text: dueText(r, c.name),
    };
  });
  const booked = new Set((d.due ?? []).filter((r) => r.has_upcoming_booking).map((r) => r.membership_id));
  const quiet = (d.quiet ?? []).filter((r) => (r.days_since_last ?? 0) >= 90 && !seen.has(r.membership_id) && !booked.has(r.membership_id)).slice(0, 10).map((r): WhoRow => ({
    key: `quiet-${r.membership_id}`, membership_id: r.membership_id, name: r.full_name, phone: r.phone, email: r.email, tone: "quiet",
    reason: `Last visit ${count(r.days_since_last!, "day")} ago`, text: quietText(r, c.name),
  }));

  const timed = c.treatments.filter((t) => t.recall_weeks).length;
  let gap: Gap | null = null;
  let say: string;
  if (d.due === null) say = "I couldn't load who's due just now. Try again in a moment.";
  else if (due.length) {
    const late = due.filter((r) => r.tone === "overdue").length;
    const top = firstName(due[0].name);
    say = `${count(due.length, "patient")} ${due.length === 1 ? "is" : "are"} due and not booked${late && late < due.length ? `, ${late} already overdue` : ""}. ${top ? `I'd start with ${top}. ` : ""}I wrote the ${due.length === 1 ? "text" : "texts"}, you press send.`;
  } else if (quiet.length) say = `Nobody is due this week, but ${count(quiet.length, "patient")} ${quiet.length === 1 ? "hasn't" : "haven't"} been in for 90 days or more. A friendly hello could help.`;
  else if (d.patients === 0) {
    say = "No patients have joined your app yet, so there's nobody to remind. Let's get the first ones in.";
    gap = { title: "Nobody to remind yet", body: "Once patients join and you log a treatment at check-in, I'll tell you when each one is due again.", action: "share" };
  } else if (c.treatments.length && !timed) {
    say = "I can't tell who's due yet, because none of your treatments say when patients should come back.";
    gap = { title: "Tell me when patients are due again", body: `None of your ${count(c.treatments.length, "treatment")} ${c.treatments.length === 1 ? "has" : "have"} a "due again" time. Start with your most popular ones.`, action: "recall" };
  } else if (d.due.length === 0) {
    say = "Nobody is due yet. I start counting when you log a treatment with a \"due again\" time at check-in.";
    gap = { title: "Nothing to count from yet", body: "Open a patient at check-in and log what they had done. I'll tell you when it's time for the next one.", action: "checkin" };
  } else say = d.quiet ? "You're all caught up. Nobody is waiting on a message this week, and nobody has gone quiet." : "You're all caught up. Nobody who's due this week is waiting on a message.";
  // Even with people on the list, a menu with no timing means the list is missing patients. Same with nobody joined.
  if (!gap && !due.length && c.treatments.length && !timed) gap = { title: "Tell me when patients are due again", body: "None of your treatments have a \"due again\" time yet.", action: "recall" };
  return { due, quiet, say, gap };
}

/* ───────────── offers ───────────── */

export const PERKS = ["10% off", "15% off", "$25 off", "A free add-on with"] as const;
export type OfferIdea = {
  id: string; title: string; why: string;
  /** A one-time offer to open in the editor. `about` is what the perk applies to ("your next HydraFacial"). */
  draft?: DeskOffer; about?: string;
  /** Or a ready-made automatic gift that's switched off. */
  gift?: { slug: string; name: string };
  cta: string;
};

const endOf = (now: number, days: number) => { const d = new Date(now + days * DAY); d.setHours(23, 59, 59, 0); return d.toISOString(); };
const live = (o: DeskOffer, now: number) => o.is_active && (!o.expires_at || new Date(o.expires_at).getTime() > now);
export const offerTitle = (perk: string, about: string) => `${perk} ${about}`;
const newOffer = (now: number, about: string, t?: AtlasTreatment): DeskOffer => ({
  id: null, title: offerTitle(PERKS[0], about), description: "Show this at the front desk. One per patient.",
  image_url: t?.image_url ?? null, expires_at: endOf(now, 14), is_active: true,
  // Never featured by default: featuring tells every patient. That's the owner's tick to make.
  is_featured: false,
});

/** The next time a date gift comes round ({month, day}); rule-based and undated ones are left to the builder. */
export function nextDate(cfg: Record<string, unknown> | null, now: number): Date | null {
  const m = Number(cfg?.month), d = Number(cfg?.day);
  if (!m || !d) return null;
  const y = new Date(now).getFullYear();
  const at = new Date(y, m - 1, d, 23, 59);
  return at.getTime() >= now ? at : new Date(y + 1, m - 1, d, 23, 59);
}

const DOW = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const GIFT_WHY: Record<string, string> = {
  welcome: "New patients get nothing when they join. A welcome gift gives them a reason to come in.",
  birthday: "Patients with a birthday on file aren't getting anything from you.",
  comeback: "Patients who stop coming in don't hear from you.",
};

export const offerLine = (n: number) => `I have ${count(n, "idea")} for your offers. Pick one, change anything you like, and it only goes live when you save it.`;
export function buildOffers(d: AtlasData, c: AtlasClinic, now = Date.now()): { ideas: OfferIdea[]; say: string } {
  const ideas: OfferIdea[] = [];
  const liveOffers = (d.offers ?? []).filter((o) => live(o, now));

  for (const o of liveOffers) {
    const left = o.expires_at ? Math.ceil((new Date(o.expires_at).getTime() - now) / DAY) : null;
    if (left !== null && left <= 3) ideas.push({ id: `extend-${o.id}`, title: `Keep "${o.title}" going`, why: `It ends ${shortDay(new Date(o.expires_at!))}. I can give it two more weeks.`, draft: { ...o, expires_at: endOf(now, 14) }, cta: "Review new date" });
  }

  // The treatment most patients are due for and haven't booked.
  const tally = new Map<string, Set<string>>();
  for (const r of d.due ? dueNow(d.due, now) : []) if (canPromote(r.treatment_name)) tally.set(r.treatment_name, (tally.get(r.treatment_name) ?? new Set()).add(r.membership_id));
  const [topName, people] = [...tally].sort((a, b) => b[1].size - a[1].size)[0] ?? [];
  const covers = (name: string) => liveOffers.some((o) => o.title.toLowerCase().includes(name.toLowerCase()));
  if (topName && !covers(topName)) {
    const about = `your next ${topName}`;
    ideas.push({ id: `due-${topName}`, title: `Bring back your ${topName} patients`, why: `${count(people!.size, "patient")} ${people!.size === 1 ? "is" : "are"} due for it and ${people!.size === 1 ? "hasn't" : "haven't"} booked.`, about, draft: newOffer(now, about, c.treatments.find((t) => t.name === topName)), cta: "Review offer" });
  } else if (d.offers && !liveOffers.length) {
    const ok = c.treatments.filter((t) => canPromote(t.name));
    // Something gentle and easy to say yes to: a skin treatment when the menu has one.
    const t = ok.find((x) => /facial|dermaplan|peel/i.test(x.name)) ?? ok.find((x) => x.category === "Skin") ?? ok[0];
    const about = t ? `your next ${t.name}` : "your next visit";
    ideas.push({ id: "first", title: t ? `Start with an offer on ${t.name}` : "Start with one simple offer", why: "You have no live offer, so patients have nothing to claim when they open your app.", about, draft: newOffer(now, about, t), cta: "Review offer" });
  }

  // A clearly quiet weekday, only with enough check-ins to mean something.
  const wk = (d.weekdays ?? []).slice(0, 5), sum = wk.reduce((a, b) => a + b, 0);
  if (wk.length === 5 && sum >= 40) {
    const open = wk.map((n, i) => ({ n, i })).filter((x) => x.n > 0);
    const min = open.reduce((a, b) => (b.n < a.n ? b : a)), avg = sum / open.length;
    if (open.length >= 3 && min.n <= avg * 0.75) {
      const about = `any ${DOW[min.i]} visit`;
      ideas.push({ id: `day-${min.i}`, title: `Fill your ${DOW[min.i]}s`, why: `${DOW[min.i]} had ${count(min.n, "check-in")} in the last 8 weeks. Your average weekday has ${Math.round(avg)}.`, about, draft: { ...newOffer(now, about), description: `Good on ${DOW[min.i]}s only. Show this at the front desk. One per patient.`, expires_at: endOf(now, 28) }, cta: "Review offer" });
    }
  }

  for (const g of d.gifts ?? []) {
    if (g.is_active) continue;
    const name = g.name;
    if (GIFT_WHY[g.slug]) ideas.push({ id: `gift-${g.slug}`, title: `Turn on ${/gift$/i.test(name) ? `the ${name.toLowerCase()}` : `the "${name}" gift`}`, why: GIFT_WHY[g.slug], gift: { slug: g.slug, name }, cta: "Set it up" });
    else if (g.trigger_type === "date") {
      const at = nextDate(g.custom_trigger_config && Object.keys(g.custom_trigger_config).length ? g.custom_trigger_config : g.trigger_config, now);
      const days = at ? Math.ceil((at.getTime() - now) / DAY) : null;
      if (at && days !== null && days <= 45) ideas.push({ id: `gift-${g.slug}-${at.getFullYear()}`, title: `Get ready for ${name}`, why: `It's on ${shortDay(at)} and your ${name} gift is switched off.`, gift: { slug: g.slug, name }, cta: "Set it up" });
    }
  }
  const list = ideas.slice(0, 5);
  const say = d.offers === null && d.gifts === null ? "I couldn't load your offers just now. Try again in a moment."
    : list.length ? offerLine(list.length)
    : liveOffers.length ? `Your offers look good: ${liveOffers.length} live and nothing ending soon.` : "Nothing needs changing in your offers right now.";
  return { ideas: list, say };
}

/* ───────────── content ───────────── */

/** The same shape as content-pool's NewRequest: "Ask the team for these shots" sends it as is. */
export type ContentRequest = { title: string; detail: string | null; kind: "photo" | "video" | "any"; wanted: number; treatment_id: string | null; due_on: string | null };
export type ContentIdea = {
  /** What the post is for, and the day Atlas suggests (CP-330). */
  pillar: Pillar; day: string;
  id: string; format: "Reel" | "Photo" | "Story"; title: string; why: string;
  shots: string[]; captions: string[]; headline: string; kicker: string;
  treatment_id: string | null; image_url: string | null; request: ContentRequest;
};

/** Monday-based week number, so ideas change on Monday and stay put all week. */
export const weekOf = (now: number) => { const d = new Date(now); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY + 3) / 7); };
const at = <T,>(list: T[], n: number): T | undefined => (list.length ? list[((n % list.length) + list.length) % list.length] : undefined);

export const contentLine = (n: number) => `Here ${n === 1 ? "is a post idea" : `are ${n} post ideas`} for this week. Open one and I'll make the picture and the caption. You post it.`;
type Draft = Omit<ContentIdea, "request" | "pillar" | "day"> & { shotTitle: string };

/** Every post Atlas could suggest this week, by what it's for. Facts come from the clinic's own rows only. */
function drafts(d: AtlasData, c: AtlasClinic, week: number, now: number): Record<Pillar, Draft[]> {
  const out: Record<Pillar, Draft[]> = { trust: [], education: [], awareness: [], offers: [], proof: [] };
  const offers = c.offersOn ? (d.offers ?? []).filter((x) => live(x, now) && !claimIn(`${x.title} ${x.description ?? ""}`)).sort((a, b) => Number(b.is_featured) - Number(a.is_featured)) : [];
  for (const o of offers.slice(0, 3)) {
    const until = o.expires_at ? ` Ends ${shortDay(new Date(o.expires_at))}.` : "";
    out.offers.push({
      id: `offer-${o.id}-${week}`, format: "Story", title: `Tell people about "${o.title}"`, why: "This offer is live in your app now.", kicker: "In our app", headline: o.title,
      shots: ["Your front desk or sign, 3 seconds.", "A phone showing the offer in your app."], shotTitle: "Front desk and the offer on a phone",
      captions: [
        `${o.title}.${until} Open our app to claim it, then show it at the front desk.`,
        `A little something for our patients: ${o.title}.${until} It's waiting for you in our app.`,
        `Have you opened our app this week? ${o.title}, ready to claim.${until}`,
      ],
      treatment_id: null, image_url: null,
    });
  }

  const menu = c.treatments.filter((t) => canPromote(t.name));
  const t = at(menu, week);
  if (t) {
    const mins = t.duration_minutes ? ` Plan for about ${t.duration_minutes} minutes.` : "";
    out.education.push({
      id: `spot-${t.id}-${week}`, format: "Reel", title: `Show a visit for ${t.name}`, why: "From your menu. I pick a different treatment every week.", kicker: "Curious about", headline: t.name,
      shots: ["The room, set up and ready.", "The device or products, close up.", "Gloved hands getting ready. No patient needed."], shotTitle: `${t.name}: the room, the setup, the hands`,
      captions: [
        `Curious about ${t.name}? Here's what a visit looks like at ${c.name}.${mins} Your provider will talk through whether it's a good fit for you.`,
        `What happens at an appointment for ${t.name}? We start with your questions, then go step by step.${mins} Ask us anything in the comments.`,
        `Thinking about ${t.name}? Send us your questions. We'd rather you ask ten than book with one on your mind.`,
      ],
      treatment_id: t.id, image_url: t.image_url ?? null,
    });
  }
  const q = at(menu, week + Math.max(1, Math.floor(menu.length / 2)));
  if (q && q !== t) out.education.push({
    id: `ask-${q.id}-${week}`, format: "Reel", title: `Answer one question about ${q.name}`, why: "A question patients ask you at the desk makes an easy post.", kicker: "You asked", headline: `Your ${q.name} questions, answered`,
    shots: ["A provider answering one question to camera, 20 seconds.", "The question written on a card."], shotTitle: `One question about ${q.name}, answered on camera`,
    captions: [`You asked about ${q.name}, so we answered. What should we cover next?`, `One question we hear a lot about ${q.name}. Got another? Send it over.`],
    treatment_id: q.id, image_url: q.image_url ?? null,
  });
  out.education.push({
    id: `first-${week}`, format: "Photo", title: "Explain a first visit", why: "New patients often don't know what the first visit is like.", kicker: "First time here?", headline: "Here's how your first visit goes",
    shots: ["The chair and the consult room, daylight.", "A provider with a notepad, listening."], shotTitle: "The consult room and a provider listening",
    captions: [`First time at ${c.name}? We start with a conversation: what you'd like, your questions, and what your provider suggests. You decide from there.`, `Your first visit starts with questions, yours and ours. Bring as many as you like.`],
    treatment_id: null, image_url: null,
  });

  const p = at(c.providers, week);
  if (p) out.trust.push({
    id: `team-${p.id}-${week}`, format: "Photo", title: `Introduce ${p.name}`, why: "People like to know who they'll meet.", kicker: "Meet", headline: p.name,
    shots: [`${p.name} at work or at the front desk, facing a window.`, "One relaxed photo, phone upright."], shotTitle: `A photo of ${p.name}`,
    captions: [
      `Meet ${p.name}, part of the team at ${c.name}. Say hi next time you're in!`,
      `The face behind your next visit: ${p.name}. What would you like to ask? Leave it in the comments.`,
    ],
    treatment_id: null, image_url: null,
  });
  out.trust.push({
    id: `room-${week}`, format: "Reel", title: "A quiet look around before you open", why: "Easy to film, and new patients like to know the place first.", kicker: "Welcome to", headline: c.name,
    shots: ["Lights coming on.", "The front desk, tidy and ready.", "One treatment room, wide shot."], shotTitle: "The clinic before opening",
    captions: [`Good morning from ${c.name}. Come see us this week.`, `A minute of calm before the first appointment. See you soon at ${c.name}.`],
    treatment_id: null, image_url: null,
  }, {
    id: `prep-${week}`, format: "Reel", title: "Show how you get a room ready", why: "The careful work patients don't usually see.", kicker: "Behind the scenes", headline: "Getting the room ready for you",
    shots: ["Fresh linens going on.", "Tools and products laid out.", "The door opening for the next patient, nobody in frame."], shotTitle: "Getting a treatment room ready",
    captions: [`Before every visit, this happens. See you soon at ${c.name}.`, `The part you don't usually see: getting the room ready for you.`],
    treatment_id: null, image_url: null,
  });

  out.awareness.push({
    id: `find-${week}`, format: "Photo", title: "Show people where to find you", why: "People nearby should know your door when they see it.", kicker: "Find us", headline: `${c.name} is here`,
    shots: ["Your sign and front door in daylight.", "The view from the parking spot to the door."], shotTitle: "Your sign, your door and the way in",
    captions: [`This is our front door. Come say hello at ${c.name}.`, `Looking for ${c.name}? This is the door. Tag a friend who lives nearby.`],
    treatment_id: null, image_url: null,
  }, {
    id: `app-${week}`, format: "Story", title: "Tell people you have an app", why: "Patients can only claim offers and earn points once they've joined.", kicker: "We have an app", headline: "Points, offers and your visits in one place",
    shots: ["A phone with your app open, held at the front desk."], shotTitle: "Your app open on a phone",
    captions: [`${c.name} has an app. Join, and you'll find your points and our offers there. Ask us at the front desk.`, `Have you joined our app yet? Ask at the front desk on your next visit and we'll help you set it up.`],
    treatment_id: null, image_url: null,
  });

  out.proof.push({
    id: `words-${week}`, format: "Photo", title: "Share a patient's kind words", why: "Pick a recent review and ask the patient if you may share it. Type their exact words into the picture.", kicker: "Kind words", headline: "Thank you for trusting us",
    shots: ["A calm corner of your clinic, no people."], shotTitle: "A calm corner of the clinic, for a review post",
    captions: [`Thank you for the kind words. It means a lot to all of us at ${c.name}.`, `Notes like this make our day. Thank you from everyone at ${c.name}.`],
    treatment_id: null, image_url: null,
  });
  return out;
}

export function buildContent(d: AtlasData, c: AtlasClinic, now = Date.now(), brand: Brand = DEFAULT_BRAND): { ideas: ContentIdea[]; say: string } {
  const week = weekOf(now), stage = brand.stage ?? stageFrom(d.patients), all = drafts(d, c, week, now);
  const used = new Set<string>();
  // When a kind has nothing left to say (no live offer, no team listed), the next most useful one steps in.
  const spare: Pillar[] = ["education", "trust", "awareness", "proof"];
  const ideas = pillarsFor(stage, week).flatMap((want, i): ContentIdea[] => {
    for (const pillar of [want, ...spare]) {
      const next = all[pillar].find((x) => !used.has(x.id));
      if (!next) continue;
      used.add(next.id);
      const { shotTitle, ...idea } = next;
      // The clinic's own "never say" words: use the versions without them.
      const fine = idea.captions.filter((t) => !avoided(t, brand.avoid));
      return [{
        ...idea, captions: fine.length ? fine : idea.captions, pillar, day: POST_DAYS[i],
        request: { title: shotTitle.slice(0, 140), detail: idea.shots.join(" ").slice(0, 600), kind: idea.format === "Reel" ? "video" : "any", wanted: idea.shots.length, treatment_id: idea.treatment_id, due_on: null },
      }];
    }
    return [];
  });
  return { ideas, say: contentLine(ideas.length) };
}
