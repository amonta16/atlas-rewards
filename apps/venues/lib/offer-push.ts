/**
 * CP-333 · The phone notification an automated offer really sends, for the desk preview.
 *
 * The words are written in the database (_grant_welcome_gifts, process_birthday_offers,
 * _grant_automated_offer, trigger_automated_offers). This mirrors them, including which parts
 * a custom headline or message replaces, so the preview never promises different text.
 */
export type PushOffer = {
  name: string;
  emoji: string | null;
  trigger_type: "date" | "birthday" | "anniversary" | "signup" | "inactivity";
  custom_title: string | null;
  custom_description: string | null;
  discount_type: string | null;
  discount_value: number | null;
};

export function offerPush(o: PushOffer, business: string, endsOn: Date): { title: string; body: string } {
  const biz = business.trim() || "your spot";
  const own = o.custom_description || null;
  const points = o.discount_type === "points_bonus" && (o.discount_value ?? 0) > 0 ? o.discount_value : null;
  const named = o.custom_title ?? `${o.emoji ? `${o.emoji} ` : ""}${o.name}`;
  switch (o.trigger_type) {
    case "signup":
      return { title: points ? `🎁 +${points} welcome points!` : "🎁 A welcome gift just dropped", body: own ?? "Tap to see what's waiting on your Home tab." };
    case "birthday":
      return { title: points ? `🎂 +${points} birthday points!` : "🎂 Happy birthday — a gift is waiting", body: own ?? "Tap to open it on your Home tab." };
    case "anniversary":
      return { title: points ? `${named} · +${points} pts` : o.custom_title || "🥳 Happy Atlas-versary — a gift is waiting", body: own ?? `One year with ${biz}. Thanks for sticking around — tap to open your gift.` };
    case "inactivity":
      return { title: points ? `${named} · +${points} pts` : o.custom_title || `We miss you at ${biz} 👋`, body: own ?? "It's been a minute — a little something is waiting on your Home tab." };
    default:
      return { title: named, body: `${own ?? "A limited-time offer just went live — tap to see it."} Ends ${endsOn.toLocaleDateString("en-US", { month: "short", day: "2-digit" })}.` };
  }
}
