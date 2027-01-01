/** CP-342 · The AI half of Ask (model stubbed) and the emails about messages. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answerAsk, factsFrom } from "../lib/ask";
import { askEmail, askEmailFor } from "../lib/notifications/ask-email";
import { costCents, type Used } from "../lib/atlas-write";

const biz = {
  name: "Glow", contact_info: { phone: "(805) 555-0100", address: "1 Main St" }, welcome_message: "A med spa in SLO.", point_rules: { visit: 50, purchase_per_dollar: 1 },
  medspa_config: {
    booking: { default_url: "https://book.example.com", method: "online" }, cherry_url: "https://pay.withcherry.com/glow",
    treatments: [{ id: "hf", name: "HydraFacial", category: "Skin", description: "Cleanses and hydrates.", price_cents: 19900, duration_minutes: 45 }, { id: "old", name: "Retired peel", is_active: false }],
    shop: { enabled: true, items: [{ id: "s1", kind: "product", name: "Mineral Sunscreen", price_cents: 4800 }] }, memberships: [{ id: "m1", name: "Glow Club", price_cents: 9900, benefits: ["One facial a month"] }],
  },
};
const facts = factsFrom(biz);
const never = async () => { throw new Error("the model must not be called"); };

test("the two copies of the Ask rules are the same file", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("../lib/ask-rules.ts"), read("../../../packages/core/src/ask.ts"));
});

test("facts come from the clinic's row: active items only, booking, and a broken row never throws", () => {
  assert.deepEqual(facts.items.map((i) => i.key), ["t:hf", "i:s1"]);
  assert.equal(facts.booking, "online"); assert.equal(facts.payLater, "Cherry"); assert.equal(facts.phone, "(805) 555-0100");
  assert.equal(factsFrom({ name: "X", contact_info: null, welcome_message: null, medspa_config: "nope", point_rules: [] }).items.length, 0);
  assert.equal(factsFrom({ ...biz, medspa_config: { ...biz.medspa_config, shop: { enabled: false, items: biz.medspa_config.shop.items } } }).items.length, 1);
});

test("health questions never reach the model, even if called directly", async () => {
  for (const q of ["Is Botox safe while I'm pregnant?", "My face is swollen since yesterday", "I can't breathe", "can I take ibuprofen first?"]) {
    const a = await answerAsk(facts, q, [], never);
    assert.equal(a.from, "person", q); assert.ok(a.actions.includes("team"), q);
  }
});

test("the model sees the menu and the question, never contact details or prices", async () => {
  let sent = "";
  await answerAsk(facts, "Something relaxing? I'm jo@example.com, 805-555-0188", [{ q: "hi", a: "Hello" }], async (_s, user) => { sent = user; return { kind: "unknown", text: "", items: [] }; });
  assert.match(sent, /HydraFacial/); assert.match(sent, /\[email\]/); assert.match(sent, /\[number\]/);
  assert.doesNotMatch(sent, /jo@example|555-0188|199|19900/);
});

test("a good answer passes; prices, promises, pretending and made-up items don't", async () => {
  const say = (r: unknown) => answerAsk(facts, "what is relaxing here", [], async () => r);
  const good = await say({ kind: "answer", text: "The HydraFacial cleanses and hydrates, and takes about 45 minutes.", items: ["t:hf", "t:made-up"] });
  assert.equal(good.from, "ai"); assert.deepEqual(good.cards, ["t:hf"]);
  for (const text of ["The HydraFacial is $99 today.", "You'll look ten years younger.", "I'm Dana, the owner, and I love this one.", "It's painless and safe.", "We have a spot Tuesday at 3 pm."]) {
    const a = await say({ kind: "answer", text, items: [] });
    assert.notEqual(a.from, "ai", text); assert.ok(!a.text.includes(text), text);
  }
  for (const raw of [null, {}, "text", { kind: "answer" }, { kind: "unknown", text: "", items: [] }]) assert.ok((await say(raw)).actions.includes("team"));
});

test("what an answer costs", () => {
  let used: Used | null = null;
  void answerAsk(facts, "what is relaxing here", [], async (_s, _u, on) => { on?.({ model: "claude-opus-5-6", input: 2000, output: 200 }); return null; }, (u) => { used = u; });
  assert.ok(used); assert.ok(Math.abs(costCents(used!) - 1.2) < 1e-9);
});

test("a patient's message is emailed to the clinic's managers, or to Atlas while the clinic has no team", () => {
  const team = [{ user_id: "boss", role: "business_manager" }, { user_id: "desk", role: "business_staff" }];
  assert.equal(askEmailFor("boss", team, false), "manager"); assert.equal(askEmailFor("desk", team, false), null); // the desk gets the push and the bell
  assert.equal(askEmailFor("atlas", team, true), null); assert.equal(askEmailFor("atlas", [], true), "atlas"); assert.equal(askEmailFor("someone", [], false), null);
  const m = askEmail("patient_message", { name: "Solo Spa", slug: "solo" }, true)!;
  assert.match(m.foot, /nobody at Solo Spa has a login yet/); assert.equal(m.path, "/solo/desk?view=messages");
});
