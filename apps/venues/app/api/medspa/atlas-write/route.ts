import { NextResponse } from "next/server";
import { createClient as createServer } from "@/lib/supabase/server";
import { rateLimit, tooMany } from "@/lib/rate-limit";
import { ALERT_CENTS, costCents, STOP_CENTS, writeVersions, type Used } from "@/lib/atlas-write";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/medspa/atlas-write — CP-326 · { business_id, subject, caption } → { versions }.
 * For the clinic's own staff (staffs_business). Reads the clinic's name, writes nothing. The med spa
 * desk reaches it through its own /api/<clinic>/desk/atlas-write with the same session.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;

const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const server = createServer();
  const { data: { user } } = await server.auth.getUser();
  if (!user) return reply(401, { error: "Please sign in again." });

  const b = (await req.json().catch(() => ({}))) as { business_id?: unknown; subject?: unknown; caption?: unknown; tone?: unknown; avoid?: unknown };
  const id = typeof b.business_id === "string" && /^[0-9a-f-]{36}$/i.test(b.business_id) ? b.business_id : null;
  const subject = typeof b.subject === "string" ? b.subject.trim() : "";
  const caption = typeof b.caption === "string" ? b.caption.trim() : "";
  if (!id || !subject || caption.length < 10 || caption.length > 900) return reply(400, { error: "There's no caption to rewrite." });

  const { data: ok } = await server.rpc("staffs_business", { b_id: id });
  if (ok !== true) return reply(403, { error: "You're not on this clinic's team." });
  // Each call costs model time: 30 an hour per person, after the access check.
  const rl = await rateLimit(`atlas-write:${user.id}`, 30, 3600);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const { data: biz } = await server.from("businesses").select("name, layout_preset").eq("id", id).maybeSingle();
  if (!biz || biz.layout_preset !== "medspa") return reply(404, { error: "Med spa not found." });
  if (!process.env.ANTHROPIC_API_KEY) return reply(503, { error: "Atlas can't write new versions right now." });
  if ((await spentThisMonth(id)) >= STOP_CENTS) return reply(429, { error: "Atlas has reached this month's writing limit. Your caption is unchanged." });
  let used: Used | null = null;
  try {
    return reply(200, { versions: await writeVersions({ clinic: biz.name, subject, caption, tone: b.tone, avoid: b.avoid }, undefined, (u) => { used = u; }) });
  } catch (e) {
    console.error("[atlas-write] failed", e);
    return reply(502, { error: "Atlas couldn't write that just now. Your caption is unchanged." });
  } finally {
    if (used) await charge(id, costCents(used)); // an answer we couldn't use still cost money
  }
}

/**
 * CP-330 · This clinic's AI cost so far this month, in cents (atlas_usage, server only). If it can't be
 * read, writing goes on: the 30-an-hour limit above still holds.
 */
async function spentThisMonth(id: string): Promise<number> {
  try {
    const now = new Date(), month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const { data, error } = await createAdminClient().from("atlas_usage").select("cents").eq("business_id", id).eq("month", month).maybeSingle();
    if (error) console.warn("[atlas-write] usage not read", error.message);
    return Number(data?.cents ?? 0);
  } catch (e) { console.warn("[atlas-write] usage not read", e); return 0; }
}
async function charge(id: string, cents: number): Promise<void> {
  try {
    const { data, error } = await createAdminClient().rpc("atlas_usage_add", { p_business_id: id, p_cents: cents });
    if (error) console.warn("[atlas-write] usage not saved", error.message);
    else if (Number(data) >= ALERT_CENTS && Number(data) - cents < ALERT_CENTS) console.error(`[atlas-write] clinic ${id} passed $${ALERT_CENTS / 100} of AI this month`);
  } catch (e) { console.warn("[atlas-write] usage not saved", e); }
}
