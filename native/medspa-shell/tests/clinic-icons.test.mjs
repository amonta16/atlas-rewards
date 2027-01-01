/** CP-327 · npm test (in native/medspa-shell). Needs Node 22.6+ for the TypeScript import. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  aliasXml, analyse, androidArtSize, androidString, cleanName, diffRegistry, mergeRegistry, patchManifest,
  patchPbxproj, resName, skipReason, valuesXml,
} from "../scripts/clinic-icons-lib.mjs";
import { iconOffer, iconRow } from "../../../apps/medspa/lib/clinic-icon-rules.ts";

const row = (o = {}) => ({ slug: "dermscapes", name: "Dermscapes", status: "active", is_demo: false, layout_preset: "medspa", ...o });
const reg = (slug, o = {}) => ({ slug, name: slug, icon: "a", background: "#FFFFFF", retired: false, ...o });
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

/** A plain image with one colored rectangle, as raw RGBA. */
function image(width, height, bg, rect, color) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [l, t, w, h] = rect, on = x >= l && x < l + w && y >= t && y < t + h;
    data.set(on ? color : bg, (y * width + x) * 4);
  }
  return { data, width, height };
}

test("only live clinics get an icon", () => {
  assert.equal(skipReason(row()), null);
  assert.equal(skipReason(row({ is_demo: true })), "demo");
  assert.equal(skipReason(row({ slug: "pv-tour-spa" })), "pitch app");
  assert.equal(skipReason(row({ slug: "medspa-slo" })), "showcase");
  assert.equal(skipReason(row({ status: "archived" })), "archived");
  assert.equal(skipReason(row({ status: "paused" })), "paused");
  assert.equal(skipReason(row({ layout_preset: "food" })), "not a med spa");
  assert.match(skipReason(row(), { dermscapes: "test" }), /excluded/);
  assert.ok(skipReason(row({ slug: "../evil" })));
  assert.ok(skipReason(row({ name: "  " })));
});

test("a shipped clinic is never dropped, only retired, and can come back", () => {
  const gone = mergeRegistry([reg("a"), reg("b")], [reg("b")], new Set(["b"]));
  assert.deepEqual(gone.map((c) => [c.slug, c.retired]), [["a", true], ["b", false]]);
  assert.deepEqual(diffRegistry([reg("a"), reg("b")], gone), { added: [], changed: [], retired: ["a"] });
  assert.equal(mergeRegistry(gone, [], new Set(["a", "b"]))[0].retired, false);
});

test("a new clinic, a new name or a new picture asks for a store build", () => {
  const d = diffRegistry([reg("a"), reg("b"), reg("c")], [reg("a", { name: "New" }), reg("b", { icon: "z" }), reg("c"), reg("d")]);
  assert.deepEqual(d, { added: ["d"], changed: ["a", "b"], retired: [] });
});

test("names are safe in the Android project", () => {
  assert.equal(androidString(`Dr. O'Neil & "Co" <3`), `Dr. O\\'Neil &amp; \\"Co\\" &lt;3`);
  assert.equal(androidString("@home spa"), "\\@home spa");
  assert.equal(cleanName(" A\n  Spa "), "A Spa");
  assert.equal(resName("spa-by-the-bay"), "clinic_spa_by_the_bay");
  assert.match(valuesXml([reg("a", { name: "B&B" })]), /translatable="false">B&amp;B</);
});

test("both projects are patched the same way every time", () => {
  const manifest = read("../android/app/src/main/AndroidManifest.xml"), pbx = read("../ios/App/App.xcodeproj/project.pbxproj");
  const two = [reg("a-b"), reg("c")];
  const m = patchManifest(manifest, two), p = patchPbxproj(pbx, two);
  assert.equal(patchManifest(m, two), m);
  assert.equal(patchPbxproj(p, two), p);
  assert.ok(m.includes(aliasXml(two[0])));
  assert.equal(p.match(/ALTERNATE_APPICON_NAMES = "Clinic-a-b Clinic-c";/g).length, 2);
  assert.ok(!patchPbxproj(p, []).includes("ALTERNATE_APPICON_NAMES"));
  assert.throws(() => patchManifest("<manifest/>", two), /markers/);
});

test("the launcher name from 1.1 is still there, and only the normal icon starts on", () => {
  const m = read("../android/app/src/main/AndroidManifest.xml");
  assert.match(m, /<activity-alias\s+android:name="\.MainActivity"/);
  const aliases = m.match(/<activity-alias[\s\S]*?<\/activity-alias>/g);
  assert.equal(aliases.filter((a) => !a.includes('android:enabled="false"')).length, 1);
  assert.ok(!/<activity\s[\s\S]*?<\/activity>/.exec(m)[0].includes("category.LAUNCHER"));
});

test("icon quality", () => {
  const W = [255, 255, 255, 255], G = [40, 120, 60, 255];
  const good = analyse(image(1024, 1024, W, [256, 256, 512, 512], G));
  assert.deepEqual([good.background, good.uniform, good.warnings], ["#FFFFFF", true, []]);
  assert.match(analyse(image(100, 100, W, [20, 20, 50, 50], G)).reject, /too small/);
  assert.equal(analyse(image(600, 600, W, [0, 0, 0, 0], G)).reject, "blank image");
  assert.match(analyse(image(1024, 1024, W, [50, 400, 900, 200], G)).warnings.join(), /wordmark/);
  assert.match(analyse(image(300, 400, W, [100, 100, 100, 200], G)).warnings.join(), /small.*not square/);
  const pale = analyse(image(600, 600, [0, 0, 0, 0], [200, 200, 200, 200], W), "#112233");
  assert.equal(pale.background, "#112233"); // white art on see-through: never white on white
  assert.equal(analyse(image(600, 600, [0, 0, 0, 0], [200, 200, 200, 200], G)).background, "#FFFFFF");
});

test("artwork stays inside the circle Android always shows", () => {
  const size = androidArtSize(1024, { uniform: true, box: { reachX: 480, reachY: 480 } });
  assert.ok(Math.hypot(480, 480) * (size / 1024) <= 132.5);
  assert.equal(androidArtSize(1024, { uniform: true, box: { reachX: 100, reachY: 100 } }), 288);
  assert.equal(androidArtSize(1024, { uniform: false, box: {} }), 296);
});

const phone = (o = {}) => ({ clinics: ["a", "b"], current: null, asked: [], showsName: true, applies: "leave", ...o });
test("the question: once per clinic, only after joining", () => {
  assert.deepEqual(iconOffer(phone(), "a", true), { kind: "clinic", key: "clinic:a" });
  assert.equal(iconOffer(phone(), "a", false), null, "guest");
  assert.equal(iconOffer(null, "a", true), null, "website or older app");
  assert.equal(iconOffer(phone({ current: "a" }), "a", true), null, "already on");
  assert.equal(iconOffer(phone({ asked: ["clinic:a"] }), "a", true), null, "asked before");
  assert.equal(iconOffer(phone(), "new", true), null, "not in this build");
  assert.deepEqual(iconOffer(phone({ asked: ["clinic:a"] }), "b", true), { kind: "clinic", key: "clinic:b" }, "second clinic");
});

test("wearing another clinic's icon at a clinic without one", () => {
  assert.deepEqual(iconOffer(phone({ current: "a" }), "new", true), { kind: "normal", key: "normal:new" });
  assert.equal(iconOffer(phone({ current: "a", asked: ["normal:new"] }), "new", true), null);
});

test("Profile row", () => {
  assert.equal(iconRow(null, "a", true), null);
  assert.equal(iconRow(phone(), "a", true), "switch");
  assert.equal(iconRow(phone(), "a", false), null);
  assert.equal(iconRow(phone({ current: "a" }), "a", false), "switch", "signed out, can still turn it off");
  assert.equal(iconRow(phone({ current: "a" }), "new", true), "reset");
  assert.equal(iconRow(phone(), "new", true), null);
});
