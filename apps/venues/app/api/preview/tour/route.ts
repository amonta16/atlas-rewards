import { NextResponse } from "next/server";
import { createClient as createServer } from "@/lib/supabase/server";
import { clean } from "@/lib/landing/notify";
import { buildPreview } from "@/lib/preview/build";
import { paletteFromSeed, parseColor } from "@/lib/preview/colors";
import { fetchFirstLogo } from "@/lib/preview/logo";
import { checkUrl } from "@/lib/preview/safe-fetch";
import { isTourSlug, newTourSlug, previewDb, TOUR_EXPIRES, tourOpenUrl, tourUrl, uploadLogo } from "@/lib/preview/store";

/**
 * /api/preview/tour — CP-323 · pitch apps for door visits (agency_admin only, /agency/pitch-apps).
 *
 * POST   { business_name, website?, phone?, address? }        build one, waits (1–2 min)
 * PATCH  { id, rebuild: true } | { id, logo_url?, primary? }  read the site again, or fix the brand
 * DELETE { id }                                               remove the app and its photos
 *
 * Unlike /api/preview/start it posts no lead, records no funnel event and starts no bonus clock.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function admin(): Promise<string | null> {
  const server = createServer();
  const { data: { user } } = await server.auth.getUser();
  if (!user) return null;
  const { data } = await server.from("business_users").select("role").eq("user_id", user.id).eq("role", "agency_admin").limit(1);
  return data?.length ? user.id : null;
}

function publicUrl(v: unknown): string | null | "bad" {
  const s = clean(v, 500);
  if (!s) return null;
  try { return checkUrl(/^https?:\/\//i.test(s) ? s : `https://${s}`).toString(); } catch { return "bad"; }
}

type Row = { id: string; slug: string; logo_url: string | null; colors: { accent?: string } | null };
async function tourById(id: unknown): Promise<Row | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await previewDb().from("app_previews").select("id, slug, logo_url, colors").eq("id", id).maybeSingle();
  const row = data as Row | null;
  return row && isTourSlug(row.slug) ? row : null;
}

async function result(id: string) {
  const { data } = await previewDb().from("app_previews").select("id, slug, status, build_error, treatments_are_examples").eq("id", id).single();
  const slug = (data as { slug: string }).slug;
  return { ok: true, url: tourUrl(slug), open_url: tourOpenUrl(slug), ...data };
}

export async function POST(req: Request) {
  const userId = await admin();
  if (!userId) return reply(403, { error: "Admins only." });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, { error: "Invalid request." }); }
  const name = clean(b.business_name, 120);
  if (!name) return reply(400, { error: "Business name is required." });
  const website = publicUrl(b.website);
  if (website === "bad") return reply(400, { error: "That website address isn't allowed." });
  const { data, error } = await previewDb().from("app_previews").insert({
    slug: newTourSlug(name), business_name: name, website, phone: clean(b.phone, 40) || null, address: clean(b.address, 200) || null,
    source: "manual", status: "building", expires_at: TOUR_EXPIRES, created_by: userId,
  }).select("id").single();
  if (error || !data) { console.error("[tour] insert failed", error?.message); return reply(500, { error: "Couldn't save that app." }); }
  await buildPreview(data.id);
  return reply(200, await result(data.id));
}

export async function PATCH(req: Request) {
  if (!(await admin())) return reply(403, { error: "Admins only." });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, { error: "Invalid request." }); }
  const row = await tourById(b.id);
  if (!row) return reply(404, { error: "App not found." });
  if (b.rebuild === true) { await buildPreview(row.id); return reply(200, await result(row.id)); }

  const update: Record<string, unknown> = {};
  const logo = publicUrl(b.logo_url);
  if (logo === "bad") return reply(400, { error: "That logo link isn't allowed." });
  if (logo) {
    const got = await fetchFirstLogo([logo], { maxTries: 1 });
    const hosted = got ? await uploadLogo(row.slug, got.png) : null;
    if (!hosted) return reply(400, { error: "Couldn't use that logo. Try another image link." });
    Object.assign(update, { logo_url: hosted, logo_is_monogram: false });
  }
  if (b.primary) {
    const seed = parseColor(clean(b.primary, 30));
    if (!seed) return reply(400, { error: "Use a color like #8A5A44." });
    update.colors = paletteFromSeed(seed, row.colors?.accent ?? null, { allowMuted: true });
  }
  if (!Object.keys(update).length) return reply(400, { error: "Nothing to change." });
  const { error } = await previewDb().from("app_previews").update(update).eq("id", row.id);
  if (error) return reply(500, { error: "Couldn't save." });
  return reply(200, await result(row.id));
}

export async function DELETE(req: Request) {
  if (!(await admin())) return reply(403, { error: "Admins only." });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, { error: "Invalid request." }); }
  const row = await tourById(b.id);
  if (!row) return reply(404, { error: "App not found." });
  const db = previewDb();
  const { error } = await db.from("app_previews").delete().eq("id", row.id);
  if (error) return reply(500, { error: "Couldn't delete it." });
  const bucket = db.storage.from("business-logos");
  const { data: files } = await bucket.list(`previews/${row.slug}`, { limit: 200 });
  const { data: logos } = await bucket.list("previews", { limit: 20, search: `${row.slug}-` });
  const paths = [...(files ?? []).map((f) => `previews/${row.slug}/${f.name}`), ...(logos ?? []).filter((f) => f.name.startsWith(`${row.slug}-`)).map((f) => `previews/${f.name}`)];
  if (paths.length) await bucket.remove(paths);
  return reply(200, { ok: true });
}
