import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { offerPush, type PushOffer } from "../lib/offer-push";
import { offerArtPath } from "../lib/offer-art";

const base: PushOffer = { name: "Christmas", emoji: "🎄", trigger_type: "date", custom_title: null, custom_description: null, discount_type: "reward", discount_value: null };
const ends = new Date(2027, 0, 3);

test("holiday offers show the name and the end date the database adds", () => {
  assert.deepEqual(offerPush(base, "Flippo's ", ends), { title: "🎄 Christmas", body: "A limited-time offer just went live — tap to see it. Ends Jan 03." });
});
test("welcome and birthday notifications keep their fixed title; only the message changes", () => {
  assert.equal(offerPush({ ...base, trigger_type: "signup", custom_title: "Hi", custom_description: "Free game" }, "F", ends).title, "🎁 A welcome gift just dropped");
  assert.equal(offerPush({ ...base, trigger_type: "birthday", custom_title: "Hi", custom_description: "Free game" }, "F", ends).body, "Free game");
});
test("points and win-back wording", () => {
  assert.equal(offerPush({ ...base, trigger_type: "signup", discount_type: "points_bonus", discount_value: 200 }, "F", ends).title, "🎁 +200 welcome points!");
  assert.equal(offerPush({ ...base, trigger_type: "inactivity" }, "Flippo's ", ends).title, "We miss you at Flippo's 👋");
});
test("every occasion's card exists, unknown ones get the general card", () => {
  for (const s of ["birthday", "welcome", "anniversary", "comeback", "custom_occasion", "black_friday", "christmas", "easter", "fourth_of_july", "halloween", "labor_day", "memorial_day", "new_years", "st_patricks", "valentines", "summer_kickoff", "mothers_day"])
    assert.ok(existsSync(new URL(`../public${offerArtPath(s)}`, import.meta.url)), s);
  assert.equal(offerArtPath("something"), "/offer-art/custom_occasion.jpg");
});
