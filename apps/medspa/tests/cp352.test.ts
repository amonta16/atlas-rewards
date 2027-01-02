/** CP-352: the black points card and the simpler reward boxes. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("reward boxes carry no brand color", () => {
  assert.doesNotMatch(read("../components/reward-face.tsx"), /var\(--p|(bg|text|border|ring)-brand/);
});
test("no progress on the points card or the reward boxes", () => {
  for (const f of ["../components/reward-face.tsx", "../components/points-card.tsx"]) assert.doesNotMatch(read(f), /to go|percent|width:/, f);
});
