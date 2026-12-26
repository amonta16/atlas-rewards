/**
 * CP-327 · npm run icons
 * Live clinics' names and icons → both native projects, then a report. See docs/CLINIC_ICONS.md.
 *
 *   npm run icons             pull, make every size, update Android + iPhone
 *   npm run icons -- --dry    pull and report, write nothing
 *   npm run icons:check       offline: are both projects in step with registry.json?
 *
 * Reads with the public (publishable) key, so it only sees what the app's visitors see.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  adaptiveXml, analyse, androidArtSize, cleanName, diffRegistry, iosContents, iosSet, mergeRegistry,
  patchManifest, patchPbxproj, resName, sha, skipReason, valuesXml,
} from "./clinic-icons-lib.mjs";

const SHELL = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = {
  registry: join(SHELL, "clinic-icons/registry.json"),
  exclude: join(SHELL, "clinic-icons/exclude.json"),
  env: join(SHELL, "../../apps/medspa/.env.local"),
  res: join(SHELL, "android/app/src/main/res"),
  manifest: join(SHELL, "android/app/src/main/AndroidManifest.xml"),
  assets: join(SHELL, "ios/App/App/Assets.xcassets"),
  pbxproj: join(SHELL, "ios/App/App.xcodeproj/project.pbxproj"),
};
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const json = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const put = (p, data) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };

function env(key) {
  if (process.env[key]) return process.env[key];
  if (!existsSync(P.env)) return null;
  const m = readFileSync(P.env, "utf8").match(new RegExp(`^${key}=(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : null;
}

async function pullRows() {
  const url = env("NEXT_PUBLIC_SUPABASE_URL"), key = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (apps/medspa/.env.local)");
  const r = await fetch(`${url}/rest/v1/businesses?select=slug,name,status,is_demo,layout_preset,app_icon_url,brand_colors&layout_preset=eq.medspa&order=slug&limit=1000`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`Clinic list failed: HTTP ${r.status}`);
  return r.json();
}

async function download(url) {
  if (!/^https:\/\//.test(url)) throw new Error("not an https link");
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 15e6) throw new Error("over 15 MB");
  return buf;
}

/** Every size both projects need, as [path, bytes]. */
async function render(slug, source, brand) {
  const { data, info } = await sharp(source).rotate().ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const a = analyse({ data, width: info.width, height: info.height }, brand);
  if (a.reject) return a;
  const side = Math.max(info.width, info.height), padX = Math.floor((side - info.width) / 2), padY = Math.floor((side - info.height) / 2);
  const square = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extend({ left: padX, right: side - info.width - padX, top: padY, bottom: side - info.height - padY, background: a.background })
    .flatten({ background: a.background }).png().toBuffer();
  const mid = side / 2, b = a.box;
  const reachX = Math.max(mid - (b.left + padX), b.left + padX + b.width - mid), reachY = Math.max(mid - (b.top + padY), b.top + padY + b.height - mid);
  const art = androidArtSize(side, { uniform: a.uniform, box: { reachX, reachY } });
  const png = { compressionLevel: 9, palette: false };
  const files = [
    [join(P.assets, `${iosSet(slug)}.appiconset/${iosSet(slug)}.png`), await sharp(square).resize(1024, 1024).removeAlpha().png(png).toBuffer()],
    [join(P.assets, `${iosSet(slug)}.appiconset/Contents.json`), iosContents(slug)],
    [join(P.res, `mipmap-anydpi-v26/${resName(slug)}.xml`), adaptiveXml(slug)],
  ];
  const canvas = await sharp({ create: { width: 432, height: 432, channels: 3, background: a.background } })
    .composite([{ input: await sharp(square).resize(art, art).toBuffer() }]).png().toBuffer();
  for (const [d, k] of Object.entries(DENSITY)) {
    files.push([join(P.res, `mipmap-${d}/${resName(slug)}_fg.png`), await sharp(canvas).resize(108 * k).removeAlpha().png(png).toBuffer()]);
    files.push([join(P.res, `mipmap-${d}/${resName(slug)}.png`), await sharp(square).resize(48 * k).removeAlpha().png(png).toBuffer()]);
  }
  return { ...a, files };
}

function writeProjects(reg) {
  put(join(P.res, "values/clinic_icons.xml"), valuesXml(reg));
  put(P.manifest, patchManifest(readFileSync(P.manifest, "utf8"), reg));
  put(P.pbxproj, patchPbxproj(readFileSync(P.pbxproj, "utf8"), reg));
  put(P.registry, JSON.stringify(reg, null, 2) + "\n");
}

async function check() {
  const reg = json(P.registry, []), bad = [];
  const same = (p, want) => { if (!existsSync(p) || readFileSync(p, "utf8").replace(/\r\n/g, "\n") !== want) bad.push(p); };
  same(join(P.res, "values/clinic_icons.xml"), valuesXml(reg));
  same(P.manifest, patchManifest(readFileSync(P.manifest, "utf8"), reg));
  same(P.pbxproj, patchPbxproj(readFileSync(P.pbxproj, "utf8"), reg));
  const image = async (p, size) => {
    const m = existsSync(p) ? await sharp(p).metadata() : null;
    if (!m || m.width !== size || m.height !== size || m.hasAlpha) bad.push(p);
  };
  for (const { slug } of reg) {
    same(join(P.assets, `${iosSet(slug)}.appiconset/Contents.json`), iosContents(slug));
    same(join(P.res, `mipmap-anydpi-v26/${resName(slug)}.xml`), adaptiveXml(slug));
    await image(join(P.assets, `${iosSet(slug)}.appiconset/${iosSet(slug)}.png`), 1024);
    for (const [d, k] of Object.entries(DENSITY)) {
      await image(join(P.res, `mipmap-${d}/${resName(slug)}_fg.png`), 108 * k);
      await image(join(P.res, `mipmap-${d}/${resName(slug)}.png`), 48 * k);
    }
  }
  if (bad.length) { console.error(`Out of step with registry.json, run "npm run icons":\n  ${bad.join("\n  ")}`); process.exitCode = 1; }
  else console.log(`Both projects match the registry (${reg.length} clinic icon${reg.length === 1 ? "" : "s"}).`);
}

async function main() {
  if (process.argv.includes("--check")) return check();
  const dry = process.argv.includes("--dry");
  const old = json(P.registry, []), exclude = json(P.exclude, {});
  const rows = await pullRows();
  if (!rows.length) throw new Error("The database returned no med spas. Nothing was changed.");

  const skipped = [], ready = [], missing = [], poor = [], notes = [], writes = [], live = new Set();
  for (const row of rows) {
    const why = skipReason(row, exclude);
    if (why) { skipped.push(`${row.name} (${row.slug}): ${why}`); continue; }
    live.add(row.slug);
    const name = cleanName(row.name), was = old.find((c) => c.slug === row.slug);
    const kept = was ? "; the icon already in the app stays" : "; its patients see the normal icon";
    // A new name still ships when only the picture is unusable.
    const keep = () => { if (was) ready.push({ ...was, name }); };
    if (!row.app_icon_url) { missing.push(`${name} (${row.slug}): no app icon uploaded${kept}`); keep(); continue; }
    let source, made;
    try { source = await download(row.app_icon_url); made = await render(row.slug, source, row.brand_colors?.primary); }
    catch (e) { poor.push(`${name} (${row.slug}): could not read the icon (${e.message})${kept}`); keep(); continue; }
    if (made.reject) { poor.push(`${name} (${row.slug}): ${made.reject}${kept}`); keep(); continue; }
    ready.push({ slug: row.slug, name, icon: sha(source), background: made.background });
    writes.push(...made.files);
    for (const w of made.warnings) notes.push(`${name} (${row.slug}): ${w}`);
    if (name.length > 12) notes.push(`${name} (${row.slug}): long name, Android may cut it short under the icon`);
  }

  const next = mergeRegistry(old, ready, live), diff = diffRegistry(old, next);
  if (!dry) { for (const [p, data] of writes) put(p, data); writeProjects(next); }

  const list = (title, a) => { if (a.length) console.log(`\n${title}\n${a.map((s) => `  - ${s}`).join("\n")}`); };
  console.log(`${dry ? "Dry run, nothing written. " : ""}${ready.length} clinic icon${ready.length === 1 ? "" : "s"} ready: ${ready.map((c) => c.name).join(", ") || "none"}`);
  list("MISSING ICON", missing);
  list("POOR ICON, not used", poor);
  list("COULD LOOK BETTER", notes);
  list("LEFT OUT", skipped);
  list("NO LONGER LIVE, icon kept in the app for phones already using it", diff.retired);
  const n = diff.added.length + diff.changed.length;
  console.log(n
    ? `\nSTORE BUILD NEEDED on both stores. New: ${diff.added.join(", ") || "none"}. Changed: ${diff.changed.join(", ") || "none"}.\nSteps: docs/CLINIC_ICONS.md`
    : "\nNo icon or name changes since the last run.");
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
