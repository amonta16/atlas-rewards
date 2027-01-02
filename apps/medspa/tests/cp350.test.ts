/** CP-350: articles instead of products under the scan, Profile in three tabs, no brand color on Ask's questions. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ARTICLES, articlesFor, minutes } from "../lib/articles";
import { pickReminders, type TreatmentLogRow } from "../lib/medspa";

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("a treatment's article shows only where the clinic offers it", () => {
  const ids = (names: string[]) => articlesFor(names.map((name) => ({ name }))).map((a) => a.id);
  assert.deepEqual(ids([]), ["sunscreen", "start-retinol", "first-visit"]);
  assert.ok(ids(["Lip filler"]).includes("before-filler"));
  assert.ok(!ids(["Lip filler"]).includes("laser-hair-removal"));
  assert.deepEqual(ids(["Botox", "Dermal filler"]).slice(0, 2), ["wrinkle-relaxers", "sunscreen"]);
});
test("every article is readable, has a real photo, and names no brand or promised result", () => {
  assert.equal(new Set(ARTICLES.map((a) => a.id)).size, ARTICLES.length);
  for (const a of ARTICLES) {
    const words = JSON.stringify([a.title, a.excerpt, a.sections]);
    assert.ok(existsSync(new URL(`../public${a.image}`, import.meta.url)), a.image);
    assert.ok(minutes(a) >= 1 && a.sections.length >= 3, a.id);
    assert.doesNotMatch(words, /botox|juv[eé]derm|hydrafacial|morpheus|guarantee|erase|cure|—/i, a.id);
    for (const s of a.sources) assert.match(s.url, /^https:\/\/www\.(aad\.org|fda\.gov)\//);
  }
});
test("reminders: everything due, soonest first; else the last visit; nothing for a new patient", () => {
  const now = Date.now(), day = 86_400_000;
  const row = (id: string, ago: number, weeks: number | null) => ({ id, treatment_id: id, treatment_name: id, recall_weeks: weeks, performed_at: new Date(now - ago * day).toISOString() }) as TreatmentLogRow;
  assert.deepEqual(pickReminders([row("a", 7, 12), row("b", 30, 4)], now).map((r) => r.row.id), ["b", "a"]);
  const last = pickReminders([row("a", 40, null), row("b", 3, null)], now);
  assert.deepEqual([last.length, last[0].row.id, last[0].due], [1, "b", null]);
  assert.equal(pickReminders([row("old", 400, 4)], now)[0].due, null);
  assert.deepEqual(pickReminders([], now), []);
});
test("Ask's questions and the membership button stay clean", () => {
  assert.doesNotMatch(src("components/ask-screen.tsx"), /var\(--p-(soft|deep|tint|ink)\)/);
  assert.doesNotMatch(src("components/membership-banner.tsx"), /priceLabel|price_cents/);
});
