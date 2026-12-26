/**
 * CP-327 · The rules behind `npm run icons`, with no network or disk access (tests/clinic-icons.test.mjs).
 *
 * Phones only show icons that shipped inside the installed app, so every clinic is written into both
 * native projects: an <activity-alias> on Android, an alternate app icon set on iPhone.
 */
import { createHash } from "node:crypto";

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])$/;
/** Pitch apps (pv-…) and hand-made showcases never ship, even if a row for them turns up in the database. */
const NEVER = new Set(["demo", "medspa-slo"]);

/** Why this row gets no icon, or null when it is a live clinic. */
export function skipReason(row, exclude = {}) {
  if (!row || typeof row.slug !== "string" || !SLUG_RE.test(row.slug)) return "unusable web address";
  if (row.layout_preset !== "medspa") return "not a med spa";
  if (row.is_demo) return "demo";
  if (row.slug.startsWith("pv-")) return "pitch app";
  if (NEVER.has(row.slug)) return "showcase";
  if (row.status !== "active") return row.status || "not active";
  if (Object.hasOwn(exclude, row.slug) && row.slug !== "//") return `excluded: ${exclude[row.slug]}`;
  if (typeof row.name !== "string" || !cleanName(row.name)) return "no name";
  return null;
}

export const cleanName = (s) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
export const resName = (slug) => `clinic_${slug.replace(/-/g, "_")}`;
export const iosSet = (slug) => `Clinic-${slug}`;

/**
 * Next registry. A clinic that has ever shipped is never dropped, only marked retired: a phone may be
 * using its icon, and on Android removing the enabled alias would leave the app with no icon at all.
 */
export function mergeRegistry(old, ready, liveSlugs) {
  const next = new Map();
  for (const c of old) next.set(c.slug, liveSlugs.has(c.slug) ? { ...c, retired: false } : { ...c, retired: true });
  for (const c of ready) next.set(c.slug, { ...c, retired: false });
  return [...next.values()].sort((a, b) => (a.slug < b.slug ? -1 : 1));
}

/** What changed for the person deciding on a store build. */
export function diffRegistry(old, next) {
  const before = new Map(old.map((c) => [c.slug, c]));
  const out = { added: [], changed: [], retired: [] };
  for (const c of next) {
    const o = before.get(c.slug);
    if (!o) out.added.push(c.slug);
    else if (c.retired && !o.retired) out.retired.push(c.slug);
    else if (o.name !== c.name || o.icon !== c.icon || o.background !== c.background) out.changed.push(c.slug);
  }
  return out;
}

const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Android string resource: XML plus Android's own escapes. */
export function androidString(s) {
  const t = xml(s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, '\\"'));
  return /^[@?]/.test(t) ? `\\${t}` : t;
}

export function valuesXml(reg) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by "npm run icons" (scripts/clinic-icons.mjs). Do not edit. -->
<resources>
${reg.map((c) => `    <string name="${resName(c.slug)}" translatable="false">${androidString(c.name)}</string>
    <color name="${resName(c.slug)}_bg">${c.background}</color>`).join("\n")}
</resources>
`;
}

export const adaptiveXml = (slug) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/${resName(slug)}_bg" />
    <foreground android:drawable="@mipmap/${resName(slug)}_fg" />
</adaptive-icon>
`;

export const aliasXml = (c) => `        <activity-alias
            android:name=".icon.${resName(c.slug)}"
            android:targetActivity=".ShellActivity"
            android:enabled="false"
            android:exported="true"
            android:icon="@mipmap/${resName(c.slug)}"
            android:label="@string/${resName(c.slug)}">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <meta-data android:name="clinic" android:value="${c.slug}" />
        </activity-alias>
`;

const START = "        <!-- clinic-icons:start (written by npm run icons, do not edit) -->\n";
const END = "        <!-- clinic-icons:end -->\n";
export function patchManifest(text, reg) {
  const src = text.replace(/\r\n/g, "\n");
  const a = src.indexOf(START), b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error("AndroidManifest.xml has lost its clinic-icons markers");
  return src.slice(0, a + START.length) + reg.map(aliasXml).join("") + src.slice(b);
}

/** Xcode writes CFBundleAlternateIcons into Info.plist from this build setting (Apple: don't edit the plist). */
export function patchPbxproj(text, reg) {
  const src = text.replace(/\r\n/g, "\n").replace(/^\t+ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = [^\n]*\n/gm, "");
  const line = reg.length ? `\t\t\t\tASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = "${reg.map((c) => iosSet(c.slug)).join(" ")}";\n` : "";
  const primary = /^\t+ASSETCATALOG_COMPILER_APPICON_NAME = [^\n]*\n/gm;
  const found = src.match(primary)?.length ?? 0;
  if (found !== 2) throw new Error(`project.pbxproj: expected 2 app icon settings (Debug, Release), found ${found}`);
  return src.replace(primary, (m) => line + m);
}

export const iosContents = (slug) => JSON.stringify({
  images: [{ filename: `${iosSet(slug)}.png`, idiom: "universal", platform: "ios", size: "1024x1024" }],
  info: { author: "xcode", version: 1 },
}, null, 2) + "\n";

export const sha = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 16);
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const median = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1] ?? 0; };

/**
 * Read an RGBA image: background color, where the artwork sits, and what is wrong with it.
 * `reject` = not usable, the clinic keeps the normal icon. `warnings` = it ships, but could look better.
 */
export function analyse({ data, width, height }, brand = null) {
  const at = (x, y) => (y * width + x) * 4;
  const warnings = [];
  if (Math.min(width, height) < 192) return { reject: `too small (${width}×${height}, needs 1024×1024)`, warnings };
  const edge = [];
  for (let x = 0; x < width; x++) edge.push(at(x, 0), at(x, height - 1));
  for (let y = 0; y < height; y++) edge.push(at(0, y), at(width - 1, y));
  const clear = edge.filter((i) => data[i + 3] < 128).length / edge.length > 0.1;

  let bg, uniform = true;
  if (clear) {
    // See-through artwork: white behind it, or the clinic's color when the artwork itself is pale.
    let sum = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) { sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; n++; }
    const pale = n > 0 && sum / n > 200;
    bg = pale ? (/^#[0-9a-f]{6}$/i.test(brand ?? "") ? [1, 3, 5].map((k) => parseInt(brand.slice(k, k + 2), 16)) : [34, 34, 34]) : [255, 255, 255];
    warnings.push("see-through background, a solid color was added behind it");
  } else {
    bg = [0, 1, 2].map((k) => median(edge.map((i) => data[i + k])));
    uniform = edge.filter((i) => Math.max(...bg.map((v, k) => Math.abs(data[i + k] - v))) <= 14).length / edge.length > 0.96;
  }

  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = at(x, y), a = data[i + 3] / 255;
    if (a * Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])) > 28) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { reject: "blank image", warnings };
  const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  if (Math.min(width, height) < 512) warnings.push(`small (${width}×${height}), may look soft; 1024×1024 is best`);
  if (Math.abs(width / height - 1) > 0.02) warnings.push(`not square (${width}×${height}), padding was added`);
  if (uniform && (box.width / box.height > 1.7 || box.height / box.width > 1.7)) {
    warnings.push("wide wordmark, small text will be hard to read; use the symbol alone");
  }
  return { background: hex(bg), uniform, box, warnings };
}

/**
 * Android crops icons to the phone's own shape. Artwork on a plain background is shrunk until it fits the
 * circle that is always visible (66 of 108 dp); full-bleed art fills the visible 72 dp. Returns px on a 432 canvas.
 */
export function androidArtSize(side, { uniform, box }) {
  const full = 296; // 72 dp plus a little so no edge shows
  if (!uniform) return full;
  // The artwork stays centred as uploaded, so measure from the middle of the square.
  const reach = Math.hypot(box.reachX, box.reachY);
  return Math.max(1, Math.round(Math.min(288, (132 / reach) * side)));
}
