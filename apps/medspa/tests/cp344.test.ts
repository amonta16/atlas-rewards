import { test } from "node:test";
import assert from "node:assert/strict";
import { askKind } from "@/lib/ask-kind";
import { askHeading, DEFAULT_MEDSPA_ASK, readMedspaAsk } from "@/lib/medspa";

test("CP-344: the person in the photo says hello, and a clinic can turn Atlas off", () => {
  const dana = { ...DEFAULT_MEDSPA_ASK, name: "Dana", title: "Owner", photo_url: "/d.jpg" };
  assert.equal(askHeading(dana, "Glow"), "Hi, I'm Dana, the owner");
  assert.equal(askHeading({ ...dana, photo_url: null }, "Glow"), "Welcome to Glow"); // no photo: the clinic says it
  assert.equal(askHeading({ ...dana, greeting: " Welcome in " }, "Glow"), "Welcome in");
  assert.equal(readMedspaAsk({ name: "Dana" }).mascot, true); // clinics saved before this existed
  assert.equal(readMedspaAsk({ mascot: false }).mascot, false);
});

test("CP-344: each starter question gets a fitting picture", () => {
  const want: [string, string][] = [["What helps dark spots?", "sun"], ["How much is Botox?", "price"], ["How much is a hydrating facial?", "price"], ["Any openings this week?", "time"], ["Before a wedding?", "event"],
    ["What's good for a glow?", "drop"], ["What's in the membership?", "member"], ["Do you sell gift cards?", "gift"], ["Where are you located?", "place"], ["How do points work?", "points"], ["Do you treat men?", "chat"]];
  for (const [q, k] of want) assert.equal(askKind(q), k, q);
});
