import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSocialOnly } from "@/lib/social-account";

/**
 * POST /api/account/discard-new · CP-333
 * A guest tapped Google/Apple, got a new empty account, then said they already have one. Removes the
 * empty one and signs out, so they can log in to theirs. It only ever deletes the caller's own account,
 * and only when it's Google/Apple-only, under a day old, has no phone and has joined no business.
 * Anything else is just signed out. (delete_my_account also refuses staff.)
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ removed: false });

  let removed = false;
  const fresh = Date.now() - Date.parse(user.created_at) < 24 * 3_600_000;
  if (fresh && isSocialOnly(user)) {
    const [m, p] = await Promise.all([
      supabase.from("business_memberships").select("id").eq("user_id", user.id).limit(1),
      supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle(),
    ]);
    // Any doubt (a failed read included) keeps the account.
    if (!m.error && m.data?.length === 0 && !p.error && !(p.data as { phone?: string | null } | null)?.phone) {
      const { error } = await supabase.rpc("delete_my_account");
      if (error) console.error("[discard-new]", error.message);
      removed = !error;
    }
  }
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  return NextResponse.json({ removed });
}
