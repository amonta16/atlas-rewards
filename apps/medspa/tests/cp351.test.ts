/** CP-351: the brushed metal points card and the reward boxes that show points left. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brandTone } from "../lib/brand-tone";
import { percentOf, progressTo } from "../lib/reward-state";

const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

test("dark lettering reads on the metal of any brand color, black and white included", () => {
  for (const c of ["#000000", "#ffffff", "#1e5bd8", "#7a1020", "#0b3d2e", "#f4c6cf", "#ffe600", "#5b2a86"]) {
    const metal = lum(brandTone(c)["--p-metal"]), gleam = lum(brandTone(c)["--p-gleam"]);
    assert.ok((metal + 0.05) / (lum("#0b1119") + 0.05) >= 5.9, c);
    assert.ok(gleam >= metal, c);
  }
});
test("progress goes to the cheapest reward still out of reach", () => {
  const list = [{ point_cost: 300 }, { point_cost: 50 }, { point_cost: 190 }];
  assert.deepEqual(progressTo(list, 180), { next: { point_cost: 190 }, left: 10, percent: 94 });
  assert.equal(progressTo(list, 0).next?.point_cost, 50);
  assert.deepEqual(progressTo(list, 300), { next: null, left: 0, percent: 100 });
  assert.equal(percentOf(999, 1000), 99);
});
test("reward boxes carry no brand color", () => {
  assert.doesNotMatch(readFileSync(new URL("../components/reward-face.tsx", import.meta.url), "utf8"), /var\(--p|(bg|text|border|ring)-brand/);
});
