/** CP-325 · website import, adding it to the config, the Cherry link check and "find your clinic". */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { crawlMenu, itemKey, mergeAnswers, repeatedLines } from "../lib/medspa-import";
import { addImported } from "../lib/site-import";
import { cherryLink, payPlan, readMedspaConfig, withPayPlan } from "../lib/medspa";
import { editDistance, matchScore } from "../../medspa/lib/clinic-search";

const page = (title: string, body: string) => `<html><head><title>${title}</title></head><body><nav><a href="/">Home</a><a href="/services/">Services</a><a href="/blog/news">Blog</a><a href="https://other.example/laser">Partner</a></nav><p>Call our friendly team today</p>${body}</body></html>`;
const SITE: Record<string, string> = {
  "https://spa.example/": page("Spa", "<p>Welcome to the spa, home of good skin and kind people.</p>"),
  "https://spa.example/services/": page("Services", `<a href="/botox/">Botox</a><a href="/fillers/">Fillers</a><p>Everything on our treatment menu in one place.</p>`),
  "https://spa.example/botox/": page("Botox", `<p>Botox softens lines caused by muscle movement.</p><img src="/img/botox-before-after.jpg" alt="Botox"><img src="/img/injector.jpg" alt="Botox visit" width="800" height="600">`),
  "https://spa.example/fillers/": page("Fillers", "<p>Fillers restore volume in the cheeks and lips.</p>"),
};

test("crawl goes home → services → treatments, stays on the site and survives dead pages", async () => {
  const asked: string[] = [];
  const pages = await crawlMenu("https://spa.example/", { fetcher: async (u) => { asked.push(u); const k = SITE[u] ?? SITE[`${u}/`]; if (!k) throw new Error("404"); return { html: k, url: u }; } });
  const text = pages.map((p) => p.text).join("\n");
  assert.match(text, /softens lines/);
  assert.match(text, /restore volume/);
  assert.ok(asked.every((u) => u.startsWith("https://spa.example/")), asked.join(" "));
  assert.equal(new Set(asked).size, asked.length, "no page is read twice");
  assert.equal(pages.filter((p) => p.text.includes("Call our friendly team today")).length, 1, "repeated lines are kept once");
  assert.ok(!pages.some((p) => p.images.some((i) => /before-after/.test(i.url))), "before/after photos are never offered");
});

test("crawl stops at the page limit and the deadline", async () => {
  let n = 0;
  const fetcher = async (u: string) => { n++; return { html: Array.from({ length: 30 }, (_, i) => `<a href="/laser-${n}-${i}">Laser ${i}</a>`).join(""), url: u }; };
  await crawlMenu("https://spa.example/", { fetcher, maxPages: 10 });
  assert.ok(n <= 10, String(n));
  n = 0;
  await crawlMenu("https://spa.example/", { fetcher, deadline: Date.now() - 1 });
  assert.equal(n, 1);
});

test("repeated lines need enough pages to judge", () => {
  assert.equal(repeatedLines([["a"], ["a"]]).size, 0);
  assert.deepEqual([...repeatedLines([["a", "b"], ["a"], ["a"], ["c"]])], ["a"]);
});

test("answers are validated, merged and never carry an invented price or photo", () => {
  const images = ["https://spa.example/a.jpg", "https://spa.example/b.jpg"];
  const { treatments, products } = mergeAnswers([
    { images, raw: { treatments: [
      { name: "BOTOX® Cosmetic", category: "Injectables", price: null, minutes: null, description: "Softens lines.", image: 1 },
      { name: "Laser", category: "Nonsense", price: -5, minutes: 9999, description: null, image: 7 },
      { name: "Latisse", category: "Skin", price: null, minutes: null, description: "Lash serum.", image: null },
      null, "x", { name: 4 },
    ], products: [{ name: "Latisse", price: 120.5, description: "Prescription lash serum.", image: 0 }] } },
    { images: [], raw: { treatments: [{ name: "Botox", category: "Injectables", price: 12, minutes: 15, description: "Softens lines caused by muscle movement.", image: 0 }], products: "nope" } },
    { images: [], raw: null },
  ]);
  const botox = treatments.find((t) => itemKey(t.name) === "botox")!;
  assert.equal(treatments.filter((t) => itemKey(t.name) === "botox").length, 1);
  assert.deepEqual([botox.price_cents, botox.duration_minutes, botox.image_url], [1200, 15, images[1]]);
  assert.match(botox.description, /muscle movement/);
  const laser = treatments.find((t) => t.name === "Laser")!;
  assert.deepEqual([laser.category, laser.price_cents, laser.duration_minutes, laser.image_url], ["Skin", null, null, null]);
  assert.deepEqual(products.map((p) => [p.name, p.price_cents, p.image_url]), [["Latisse", 12050, images[0]]]);
  assert.ok(!treatments.some((t) => t.name === "Latisse"), "a product is not also a treatment");
});

test("adding an import keeps what's there, skips doubles and turns the Shop on only for products", () => {
  const cfg = readMedspaConfig({ treatments: [{ id: "t1", name: "Botox", category: "Injectables", recall_weeks: 12, duration_minutes: 15, price_cents: 1300, member_price_cents: null, description: "Mine", aftercare: [], image_url: null, is_active: true }] });
  const t = (name: string) => ({ name, category: "Skin", price_cents: null, duration_minutes: null, description: "", image_url: null });
  const one = addImported(cfg, { treatments: [t("BOTOX"), t("Facial")], products: [] });
  assert.deepEqual(one.treatments.map((x) => [x.name, x.description, x.duration_minutes]), [["Botox", "Mine", 15], ["Facial", "", 0]]);
  assert.equal(one.shop.enabled, cfg.shop.enabled);
  const two = addImported(one, { treatments: [], products: [{ name: "Sunscreen", price_cents: 4000, description: "", image_url: null }] });
  assert.equal(two.shop.enabled, true);
  assert.equal(two.shop.items.at(-1)!.kind, "product");
  assert.equal(cfg.treatments.length, 1, "the original is not changed");
});

test("only Cherry's own https pages count as a Cherry link", () => {
  const at = (u?: string) => cherryLink({ cherry_url: u });
  assert.equal(at("https://pay.withcherry.com/my-spa"), "https://pay.withcherry.com/my-spa");
  assert.equal(at("pay.withcherry.com/my-spa"), "https://pay.withcherry.com/my-spa");
  for (const bad of [undefined, "", "https://withcherry.com/", "http://pay.withcherry.com/my-spa", "https://withcherry.com.evil.example/a", "https://evilwithcherry.com/a", "https://pay.withcherry.com@evil.example/a", "javascript:alert(1)"]) assert.equal(at(bad), null, String(bad));
  assert.equal(readMedspaConfig({ cherry_url: "https://pay.withcherry.com/my-spa" }).cherry_url, "https://pay.withcherry.com/my-spa", "survives a read");
  assert.deepEqual(readMedspaConfig({}).shop.financing, { klarna: false, affirm: false });
});

test("find your clinic forgives how people type", () => {
  const name = "Dermscapes Medical Spa";
  for (const q of ["dermscapes", "Dermscapes Med Spa", "dreamscapes", "Dreamscapes medical spa", "derm scapes", "spa dermscapes", "derm", "dermscape", "dermascapes"]) assert.ok(matchScore(q, name) > 0, q);
  for (const q of ["glow aesthetics", "med spa slo", "dermis", "landscapes spa", "x", ""]) assert.equal(matchScore(q, name), 0, q);
  assert.ok(matchScore("dermscapes", name) > matchScore("dreamscapes", name));
  assert.equal(editDistance("dreamscapes", "dermscapes"), 2);
});

test("the two builders share one import file", () => {
  const read = (app: string) => readFileSync(new URL(`../../${app}/lib/site-import.ts`, import.meta.url), "utf8");
  assert.equal(read("medspa"), read("venues"));
});

test("payment plan: one answer, matching what patients really see", () => {
  const link = "https://pay.withcherry.com/my-spa", last = { cherry_url: "", lender: "klarna" as const };
  const read = (raw: object) => payPlan(readMedspaConfig(raw));
  assert.deepEqual(read({}), { plan: null, ready: false }, "nobody has answered yet");
  assert.deepEqual(read({ pay_plan: "none" }), { plan: "none", ready: true });
  assert.deepEqual(read({ cherry_url: link }), { plan: "cherry", ready: true }, "set up before the question existed");
  assert.deepEqual(read({ shop: { financing: { affirm: true } } }), { plan: "lender", ready: true });
  assert.deepEqual(read({ pay_plan: "cherry" }), { plan: "cherry", ready: false }, "still needs the link");
  assert.deepEqual(read({ pay_plan: "none", cherry_url: link }), { plan: "cherry", ready: true }, "what patients see wins");
  const both = withPayPlan(readMedspaConfig({ cherry_url: link }), "both", last);
  assert.deepEqual(payPlan(both), { plan: "both", ready: true });
  const klarna = withPayPlan(both, "lender", { ...last, cherry_url: link });
  assert.equal(cherryLink(klarna), null);
  assert.deepEqual(klarna.shop.financing, { klarna: true, affirm: false });
  assert.equal(cherryLink(withPayPlan(klarna, "cherry", { ...last, cherry_url: link })), link, "changing your mind keeps the link");
  assert.deepEqual(withPayPlan(both, "none", last).shop.financing, { klarna: false, affirm: false });
  assert.deepEqual(withPayPlan(both, "both", { cherry_url: link, lender: "affirm" }).shop.financing, { klarna: false, affirm: true });
});
