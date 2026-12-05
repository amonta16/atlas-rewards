/**
 * GET /api/email/c/<outbox id>?u=<destination>&s=<sig> — CP-286 · email click redirect.
 * Counts the click (and the open) when the signature matches this email AND this destination,
 * then sends the person on. The destination must be one of our own hosts, so this is never an
 * open redirect; anything that doesn't check out lands on the home page instead.
 */
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { trackableUrl, verifyTrack } from "@/lib/automations/track-token";
import { businessUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "lvh.me";
  const id = params.id;
  const dest = req.nextUrl.searchParams.get("u") ?? "";
  const ok = UUID.test(id) && trackableUrl(dest, root) && verifyTrack(`${id}|${dest}`, req.nextUrl.searchParams.get("s"));
  if (!ok) return NextResponse.redirect(businessUrl(root, { path: "/" }), 302);
  try { await createAdminClient().rpc("email_track", { p_id: id, p_kind: "click" }); }
  catch (e) { console.warn("[email-click] not recorded:", (e as Error).message); }
  return NextResponse.redirect(dest, 302);
}
