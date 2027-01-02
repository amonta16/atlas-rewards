/** CP-352: the simpler reward boxes (CP-353 put the old points card back). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("reward boxes carry no brand color", () => {
  assert.doesNotMatch(read("../components/reward-face.tsx"), /var\(--p|(bg|text|border|ring)-brand/);
});
test("no progress bars on the points card or the reward boxes", () => {
  for (const f of ["../components/reward-face.tsx", "../app/[clinic]/(tabs)/rewards/page.tsx"]) assert.doesNotMatch(read(f), /to go|percent|width:/, f);
});
