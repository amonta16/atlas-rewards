/** CP-349: the crown membership banner on Home, and the slim skin scan card. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bannerButton, bannerTitle } from "../lib/plans";

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("the button shows the lowest price a clinic really set", () => {
  assert.equal(bannerButton([{ price_cents: 12900 }, { price_cents: 0 }, { price_cents: 9900 }], false), "Plans from $99/month");
  assert.equal(bannerButton([{ price_cents: 0 }], false), "See memberships");
  assert.equal(bannerButton([{ price_cents: 9900 }], true), "See my perks");
});

test("a long clinic name gets the short title", () => {
  assert.equal(bannerTitle("Glow Aesthetics", false), "Glow Aesthetics\nmemberships");
  assert.equal(bannerTitle("The Very Long Name Medical Spa", false), "Become a member");
  assert.equal(bannerTitle("Glow Aesthetics", true), "Your membership perks");
});

test("the scan card carries no brand color", () => {
  assert.doesNotMatch(src("components/skin-scan/scan-card.tsx"), /var\(--p|(bg|text|border|ring)-brand/);
});
