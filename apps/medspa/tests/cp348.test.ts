/** CP-348: the reward boxes and the ways to earn look the same for every spa, with no brand color in them. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("rewards board uses no brand color", () => {
  assert.doesNotMatch(src("components/rewards-board.tsx"), /var\(--p|(bg|text|border|ring)-brand/);
});

test("the +points pill is black", () => {
  const pill = src("app/globals.css").split("\n").find((l) => l.includes(".pill-ink"))!;
  assert.match(pill, /bg-black/);
});

test("Home's reward tiles use no brand color", () => {
  const home = src("app/[clinic]/(tabs)/page.tsx");
  const rail = home.slice(home.indexOf("{/* Rewards */}"), home.indexOf("{/* Book */}"));
  assert.ok(rail.length > 200);
  assert.doesNotMatch(rail, /var\(--p|(bg|text|border|ring)-brand/);
});
