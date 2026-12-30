import { test } from "node:test";
import assert from "node:assert/strict";
import { expiresIn, safeTimezone } from "../lib/expiry";
import { giftChoiceLabel, giftChoiceProblem, occasionBanner, occasionGreeting, readGiftChoices } from "../lib/gift-choices";
import { rewardPrice, rewardState } from "../lib/reward-state";
import type { GiftChoice } from "../lib/desk-types";

const at = (s: string) => new Date(s).getTime();
const NY = "America/New_York", LA = "America/Los_Angeles";

test("days are counted on the clinic's clock, not UTC", () => {
  const now = at("2026-03-17T03:30:00Z"); // Mar 16, 23:30 in New York; 20:30 in Los Angeles
  assert.equal(expiresIn("2026-03-19T03:59:59Z", NY, now), "Expires in 2 days");
  assert.equal(expiresIn("2026-03-17T03:59:59Z", NY, now), "Expires today");
  assert.equal(expiresIn("2026-03-17T03:59:59Z", LA, now), "Expires today");
  assert.equal(expiresIn("2026-03-17T10:00:00Z", LA, now), "Expires in 1 day");
  assert.equal(expiresIn("2026-03-17T03:29:59Z", NY, now), "Expired");
});
test("the day daylight saving starts still counts as one day", () => {
  assert.equal(expiresIn("2026-03-09T06:59:59Z", LA, at("2026-03-08T08:30:00Z")), "Expires today");
  assert.equal(expiresIn("2026-03-10T06:59:59Z", LA, at("2026-03-08T08:30:00Z")), "Expires in 1 day");
});
test("a missing or misspelled time zone falls back like the database does", () => {
  assert.equal(safeTimezone("Mars/Base"), LA); assert.equal(safeTimezone(null), LA); assert.equal(safeTimezone(" America/New_York "), NY);
  assert.equal(expiresIn(null, NY), null); assert.equal(expiresIn("nonsense", NY), null);
});

const g = (o: Partial<GiftChoice>): GiftChoice => ({ name: "Botox", treatment_id: "t", discount_type: "flat_cents", discount_value: 5000, gift_reward_id: null, image_url: null, ...o });
test("gift labels and what is missing", () => {
  assert.equal(giftChoiceLabel(g({})), "$50 off Botox");
  assert.equal(giftChoiceLabel(g({ discount_value: 1250 })), "$12.50 off Botox");
  assert.equal(giftChoiceLabel(g({ discount_type: "percent", discount_value: 100 })), "Free Botox");
  assert.equal(giftChoiceProblem(g({}), 1), null);
  assert.match(giftChoiceProblem(g({ discount_type: "percent", discount_value: 150 }), 2)!, /gift 2/);
  assert.match(giftChoiceProblem(g({ discount_type: "reward", discount_value: null }), 1)!, /reward/);
});
test("only a complete pair counts as two gifts", () => {
  assert.equal(readGiftChoices(null), null);
  assert.equal(readGiftChoices({ gifts: [{ ...g({}), label: "x" }] }), null);
  assert.equal(readGiftChoices({ occasion: { slug: "birthday" }, gifts: [{ ...g({}), label: "x" }, { ...g({}), label: "y" }] })!.gifts[1].key, "b");
});
test("greetings read naturally", () => {
  const c = (slug: string, occasion: string, trigger = "date") => ({ slug, occasion, trigger });
  assert.equal(occasionGreeting(c("st_patricks", "St. Patrick's Day"), "Sofia"), "Sofia, happy St. Patrick's Day!");
  assert.equal(occasionGreeting(c("birthday", "Birthday Special", "birthday"), null), "Happy birthday!");
  assert.equal(occasionGreeting(c("christmas", "Christmas"), "Sofia"), "Sofia, merry Christmas!");
  assert.equal(occasionBanner(c("st_patricks", "St. Patrick's Day")), "St. Patrick's Special");
  assert.equal(occasionBanner(c("birthday", "Birthday Special")), "Birthday Special");
});

const base = { signedIn: true, points: 250, timezone: NY, treatments: [{ id: "h", price_cents: 17900 }] };
test("rewards without expiry or treatment look as before", () => {
  assert.deepEqual(rewardState({ point_cost: 200 }, base), { open: true, expired: false, label: null, price: null });
  assert.deepEqual(rewardState({ point_cost: 300 }, base), { open: false, expired: false, label: null, price: null });
});
test("expiring rewards: open, expired, and not unlocked yet", () => {
  const now = at("2026-03-17T12:00:00Z"), r = { point_cost: 200, expires_after_days: 3 };
  assert.equal(rewardState(r, { ...base, closesAt: "2026-03-21T03:59:59Z" }, now).label, "Expires in 3 days");
  assert.deepEqual(rewardState(r, { ...base, closesAt: "2026-03-17T03:59:59Z" }, now), { open: false, expired: true, label: "Expired", price: null });
  assert.equal(rewardState(r, base, now).label, "Expires in 3 days");
  assert.equal(rewardState({ ...r, point_cost: 900 }, base, now).label, null);
});
test("the reduced price", () => {
  const p = (type: string, v: number) => rewardPrice({ point_cost: 1, treatment_id: "h", treatment_discount_type: type, treatment_discount_value: v }, base.treatments);
  assert.deepEqual(p("percent", 50), { was: 17900, now: 8950 });
  assert.deepEqual(p("flat_cents", 20000), { was: 17900, now: 0 });
  assert.equal(rewardPrice({ point_cost: 1, treatment_id: "gone", treatment_discount_type: "percent", treatment_discount_value: 50 }, base.treatments), null);
});
