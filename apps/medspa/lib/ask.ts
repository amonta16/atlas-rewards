/**
 * CP-342 · The Ask tab, server side: who welcomes the patient, what the clinic's menu can answer, and
 * the cards an answer shows. The rules for what may be said are in @atlas/core/ask, shared with the
 * venue app (where the AI key lives) so both check the same things.
 */
import { askFacts, starterQuestions, type AskFacts } from "@atlas/core/ask";
import { activeTreatments, type Clinic } from "./clinic";
import { bookingOptions, cherryLink, financingNames, askHeading, readMedspaAsk, type BookingOptions, type FinancingMethod } from "./medspa";
import { fromPrice, priceLabel } from "./plans";

export type AskCard = { key: string; name: string; price: string; image: string | null; href: string; minutes: number; options: BookingOptions };

/** What "Book" does when no treatment is named, and how the answer words it. */
export const generalBooking = (c: Clinic) => bookingOptions({ ...c.cfg.booking, message: "Hi {practice}! I'd like to book an appointment." }, c.name, c.phone, null);
export function bookingKind(o: BookingOptions): AskFacts["booking"] {
  return o.url ? "online" : o.sms || o.whatsapp ? "text" : o.phone ? "call" : null;
}

export function clinicFacts(c: Clinic): AskFacts {
  const shop = c.cfg.shop, lenders = (["klarna", "affirm"] as FinancingMethod[]).filter((m) => shop.enabled && shop.financing[m]);
  const general = generalBooking(c);
  return askFacts({
    name: c.name, phone: c.phone ?? general.phone, address: c.address, about: c.about, booking: bookingKind(general),
    payLater: cherryLink(c.cfg) ? "Cherry" : c.id === "example" && lenders.length ? financingNames(lenders) : null,
    visitPoints: c.visitPoints, pointsPerDollar: c.pointsPerDollar,
    treatments: activeTreatments(c), shopItems: shop.enabled ? shop.items : [], plans: c.plans,
  });
}

export function askCards(c: Clinic, keys: string[], isMember: boolean): AskCard[] {
  const base = `/${c.slug}/shop`;
  return keys.flatMap((key): AskCard[] => {
    const id = key.slice(2);
    if (key.startsWith("t:")) {
      const t = activeTreatments(c).find((x) => x.id === id);
      const member = isMember && t?.member_price_cents ? `From ${priceLabel(t.member_price_cents)}` : null;
      return t ? [{ key, name: t.name, price: member ?? fromPrice(t), image: t.image_url, href: `${base}/treatment/${t.id}`, minutes: t.duration_minutes, options: bookingOptions(c.cfg.booking, c.name, c.phone, t) }] : [];
    }
    const i = c.cfg.shop.enabled ? c.cfg.shop.items.find((x) => x.id === id && x.is_active) : null;
    return i ? [{ key, name: i.name, price: i.kind === "gift_card" ? "Pick an amount" : priceLabel(isMember && i.member_price_cents ? i.member_price_cents : i.price_cents) || "Price at the clinic", image: i.image_url, href: `${base}/item/${i.id}`, minutes: 0,
      options: bookingOptions({ ...c.cfg.booking, message: `Hi {practice}! I have a question about ${i.name}.` }, c.name, c.phone, null) }] : [];
  });
}

export type AskWelcome = { heading: string; photo: string | null; person: { first: string; title: string; photo: string } | null; starters: string[]; replyTime: string; mascot: boolean };

/**
 * The top of the tab. A person is named only when the clinic gave both their name and their photo, so a
 * face is never shown under someone else's name; otherwise the clinic itself says hello.
 */
export function askWelcome(c: Clinic): AskWelcome {
  const a = readMedspaAsk(c.cfg.ask), facts = clinicFacts(c);
  const first = a.name;
  const person = a.photo_url && first ? { first, title: a.title, photo: a.photo_url } : null;
  return {
    heading: askHeading(a, c.name),
    photo: person?.photo ?? a.photo_url ?? c.heroUrl, person,
    starters: a.starters.length ? a.starters : starterQuestions(facts), replyTime: a.reply_time, mascot: a.mascot,
  };
}
