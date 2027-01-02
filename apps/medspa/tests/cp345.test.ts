import assert from "node:assert/strict";
import { test } from "node:test";
import { AREAS, areasOf, areasOnMenu, guessAreas, mainArea, MAX_AREAS } from "../lib/treatment-areas";

const t = (name: string, category = "Skin", areas?: string[]) => ({ name, category, areas });

test("names lead to the right pictures", () => {
  assert.deepEqual(guessAreas(t("BOTOX® Cosmetic", "Injectables")), ["face", "lines"]);
  assert.deepEqual(guessAreas(t("Lip filler", "Injectables")), ["lips", "volume"]);
  assert.ok(guessAreas(t("SilkPeel DiamondGlow")).includes("hydration"));
  assert.ok(guessAreas(t("TCA Peel")).includes("spots"));
  assert.ok(guessAreas(t("Laser Hair Removal", "Laser")).includes("hair"));
  assert.ok(guessAreas(t("Purifying Back Treatment")).includes("back"));
  assert.deepEqual(guessAreas(t("LipoMino Shot", "Wellness")), ["wellness"]);
  assert.deepEqual(guessAreas(t("Consultation", "Consult")), []);
});

test("a clinic's own choice wins, even an empty one, and junk is dropped", () => {
  assert.deepEqual(areasOf(t("Botox", "Injectables", ["neck", "nope"])), ["neck"]);
  assert.deepEqual(areasOf(t("Botox", "Injectables", [])), []);
});

test("only pictures that lead somewhere show, and no guess passes the limit", () => {
  assert.deepEqual(areasOnMenu([t("Lip filler"), t("Botox", "Injectables")]).map((a) => a.id), ["face", "lips", "lines", "volume"]);
  for (const a of AREAS) assert.ok(areasOf(t(a.label)).length <= MAX_AREAS);
});

test("a treatment with no photo gets its most telling picture", () => {
  assert.equal(mainArea(t("Botox", "Injectables")), "lines");
  assert.equal(mainArea(t("Anything", "x", ["face"])), "face");
  assert.equal(mainArea(t("Consultation", "Consult")), null);
});
