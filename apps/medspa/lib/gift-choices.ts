/**
 * CP-336 · Two gifts, the patient keeps one. The database writes gift_choices when a clinic saves an
 * automated offer with two gifts (medspa_save_automated_offer); null means one gift, as always.
 */
import type { GiftChoice } from "./desk-types";

export type GiftOption = { key: "a" | "b"; label: string; name: string; imageUrl: string | null; isReward: boolean };
export type GiftChoices = { slug: string; occasion: string; trigger: string; gifts: [GiftOption, GiftOption] };

export function readGiftChoices(raw: unknown): GiftChoices | null {
  const r = raw as { occasion?: { slug?: string; name?: string; trigger?: string }; gifts?: (GiftChoice & { key?: string; label?: string })[] } | null;
  if (!r || !Array.isArray(r.gifts) || r.gifts.length !== 2 || r.gifts.some((g) => !g?.label)) return null;
  const opt = (g: (typeof r.gifts)[number], key: "a" | "b"): GiftOption =>
    ({ key, label: g.label!, name: g.name, imageUrl: g.image_url ?? null, isReward: g.discount_type === "reward" });
  return { slug: r.occasion?.slug ?? "", occasion: r.occasion?.name ?? "", trigger: r.occasion?.trigger ?? "", gifts: [opt(r.gifts[0], "a"), opt(r.gifts[1], "b")] };
}

/** "$50 off Botox" · "20% off HydraFacial" · "Free peel". Same words as _clean_gift() in the database. */
export function giftChoiceLabel(g: GiftChoice, rewardName?: string | null): string {
  if (g.discount_type === "reward") return rewardName || g.name || "A reward";
  const v = g.discount_value ?? 0;
  if (g.discount_type === "percent") return v === 100 ? `Free ${g.name}` : `${v}% off ${g.name}`;
  return `$${v % 100 ? (v / 100).toFixed(2) : v / 100} off ${g.name}`;
}

/** What is still missing before two gifts can be saved, in plain words; null when they are ready. */
export function giftChoiceProblem(g: GiftChoice, n: number): string | null {
  if (g.discount_type === "reward") return g.gift_reward_id ? null : `Pick a reward for gift ${n}.`;
  if (!g.name.trim()) return `Pick a treatment for gift ${n}.`;
  const v = g.discount_value ?? 0;
  return v <= 0 || (g.discount_type === "percent" && v > 100) ? `Check the discount for gift ${n}.` : null;
}

const WISH: Record<string, string> = {
  birthday: "happy birthday!", anniversary: "happy anniversary!", welcome: "welcome!", comeback: "we've missed you!", christmas: "merry Christmas!",
  easter: "happy Easter!", new_years: "happy New Year!", valentines: "happy Valentine's Day!", fourth_of_july: "happy Fourth of July!",
  black_friday: "it's Black Friday!", summer_kickoff: "happy summer!", custom_occasion: "a little something for you",
};
const slugOf = (c: Pick<GiftChoices, "slug">) => c.slug.toLowerCase().replace(/-/g, "_");

/** "Sofia, happy St. Patrick's Day!" */
export function occasionGreeting(c: Pick<GiftChoices, "slug" | "occasion" | "trigger">, firstName?: string | null): string {
  const wish = WISH[slugOf(c)] ?? (c.trigger === "date" && c.occasion ? `happy ${c.occasion.replace(/\s+special$/i, "")}!` : "a little something for you");
  const first = firstName?.trim();
  return first ? `${first}, ${wish}` : wish.charAt(0).toUpperCase() + wish.slice(1);
}

/** "St. Patrick's Special", for the strip at the top of Home. */
export function occasionBanner(c: Pick<GiftChoices, "slug" | "occasion">): string {
  const s = slugOf(c);
  if (s === "welcome") return "Welcome gift";
  if (s === "comeback" || s === "custom_occasion" || !c.occasion) return "A special for you";
  return `${c.occasion.replace(/\s+(special|day)$/i, "")} Special`;
}
