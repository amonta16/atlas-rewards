import assert from "node:assert/strict";
import { test } from "node:test";
import { barGap } from "../components/use-bar-drop";

test("the bottom bar drops only when it is really floating", () => {
  const v = (offsetTop: number, height = 800, scale = 1) => ({ offsetTop, height, scale });
  assert.equal(barGap(v(0), 800, false), 0);
  assert.equal(barGap(v(24), 800, false), 24);
  assert.equal(barGap(v(300, 500), 800, true), 0, "keyboard open");
  assert.equal(barGap(v(0, 500), 800, false), 0, "never up");
  assert.equal(barGap(v(200, 400, 2), 400, false), 0, "pinch zoom");
});
