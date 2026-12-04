/**
 * GET /api/email/o/<outbox id>?s=<sig> — CP-286 · email open pixel.
 * Always answers with a 1×1 transparent GIF (never an error a mail app would show);
 * counts the open only when the signature matches. Apple Mail pre-loads images, so
 * "opened" is an upper bound, and the desk says so.
 */
import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyTrack } from "@/lib/automations/track-token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const id = params.id;
  if (UUID.test(id) && verifyTrack(id, req.nextUrl.searchParams.get("s"))) {
    try { await createAdminClient().rpc("email_track", { p_id: id, p_kind: "open" }); }
    catch (e) { console.warn("[email-open] not recorded:", (e as Error).message); }
  }
  return new Response(GIF, {
    headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, private", "Content-Length": String(GIF.length) },
  });
}
