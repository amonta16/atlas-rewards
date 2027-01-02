/**
 * CP-336 · What a patient sees on one reward: locked, ready, or expired, with the clinic-time label
 * and, when the reward is tied to a treatment with a price, the reduced price. The database has the
 * final say when they redeem (_assert_reward_open).
 */
import { expiresIn } from "./expiry";

export type RewardRules = {
  point_cost: number; expires_after_days?: number | null; treatment_id?: string | null;
  treatment_discount_type?: string | null; treatment_discount_value?: number | null;
};
export type RewardState = { open: boolean; expired: boolean; label: string | null; price: { now: number; was: number } | null };

export function rewardPrice(r: RewardRules, treatments: { id: string; price_cents: number | null }[]): RewardState["price"] {
  const was = r.treatment_id ? treatments.find((t) => t.id === r.treatment_id)?.price_cents : null;
  const v = r.treatment_discount_value ?? 0;
  if (!was || was <= 0 || v <= 0) return null;
  if (r.treatment_discount_type === "percent") return { was, now: Math.round((was * (100 - Math.min(100, v))) / 100) };
  if (r.treatment_discount_type === "flat_cents") return { was, now: Math.max(0, was - v) };
  return null;
}

/** `closesAt`: this patient's window for the reward (reward_unlocks), when there is one. */
export function rewardState(r: RewardRules, p: { signedIn: boolean; points: number; closesAt?: string | null; timezone: string; treatments: { id: string; price_cents: number | null }[] }, now = Date.now()): RewardState {
  const enough = p.signedIn && p.points >= r.point_cost;
  const price = rewardPrice(r, p.treatments);
  const days = r.expires_after_days;
  if (!days || !enough) return { open: enough, expired: false, label: null, price };
  // Enough points and no window on file: it opens the moment they redeem, with the full time.
  const label = p.closesAt ? expiresIn(p.closesAt, p.timezone, now) : `Expires in ${days} ${days === 1 ? "day" : "days"}`;
  const expired = label === "Expired";
  return { open: !expired, expired, label, price };
}

/** CP-351 · How close the patient is to the next reward they can't redeem yet (the cheapest one). `next` is null once they have enough for all of them. */
export function progressTo<T extends { point_cost: number }>(rewards: T[], points: number): { next: T | null; left: number; percent: number } {
  const next = rewards.filter((r) => r.point_cost > points).sort((a, b) => a.point_cost - b.point_cost)[0] ?? null;
  return next ? { next, left: next.point_cost - points, percent: percentOf(points, next.point_cost) } : { next, left: 0, percent: 100 };
}
/** 0 to 100, rounded down so a bar never looks full before it is. */
export const percentOf = (points: number, cost: number) => (cost <= 0 ? 100 : Math.max(0, Math.min(100, Math.floor((points / cost) * 100))));
