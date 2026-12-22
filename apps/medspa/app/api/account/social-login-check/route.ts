import { NextResponse } from "next/server";
import { createClient } from "@atlas/core/supabase/server";
import { discardNewAccount, isReturningAccount } from "@/lib/social-login-guard";

/**
 * POST /api/account/social-login-check
 * In the MedSpa App, log-in-only Apple/Google sign in on the phone itself (native plugin), so the
 * check runs here right after: a returning account is kept ({ returning: true }); an account that
 * tap just created is deleted and signed out ({ returning: false }). See lib/social-login-guard.ts.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (isReturningAccount(user)) return NextResponse.json({ returning: true });
  await discardNewAccount(supabase);
  return NextResponse.json({ returning: false });
}
