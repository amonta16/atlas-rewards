import { NextResponse } from "next/server";
import { createClient as createServer } from "@/lib/supabase/server";
import { ImportError, importSite } from "@/lib/medspa-import";
import { checkUrl } from "@/lib/preview/safe-fetch";

/**
 * POST /api/agency/medspa-import — CP-325 · { business_id, url } → the site's treatments and products.
 * Atlas admins only (each run costs model time). Reads and returns; the builder's Save is what changes the app.
 * The med spa desk's builder reaches it through its own /api/<clinic>/desk/import-site with the same session.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const server = createServer();
  const { data: { user } } = await server.auth.getUser();
  if (!user) return reply(401, { error: "Please sign in again." });
  const { data: roles } = await server.from("business_users").select("role").eq("user_id", user.id).eq("role", "agency_admin").limit(1);
  if (!roles?.length) return reply(403, { error: "Only the Atlas team can import a website." });

  const b = (await req.json().catch(() => ({}))) as { business_id?: unknown; url?: unknown };
  const id = typeof b.business_id === "string" && /^[0-9a-f-]{36}$/i.test(b.business_id) ? b.business_id : null;
  const typed = typeof b.url === "string" ? b.url.trim().slice(0, 500) : "";
  if (!id || !typed) return reply(400, { error: "Paste the med spa's website link." });
  let url: string;
  try { url = checkUrl(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`).toString(); }
  catch { return reply(400, { error: "That doesn't look like a website link." }); }

  const { data: biz } = await server.from("businesses").select("id, name, layout_preset").eq("id", id).maybeSingle();
  if (!biz || biz.layout_preset !== "medspa") return reply(404, { error: "Med spa not found." });
  try {
    return reply(200, await importSite({ businessId: biz.id, businessName: biz.name, url }));
  } catch (e) {
    if (e instanceof ImportError) return reply(422, { error: e.message });
    console.error("[medspa-import] failed", e);
    return reply(500, { error: "The import stopped unexpectedly. Please try again." });
  }
}
