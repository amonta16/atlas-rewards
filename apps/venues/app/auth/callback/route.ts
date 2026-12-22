import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeRedirect } from "@/lib/utils";
import { needsFinish, type FinishProfile } from "@/lib/social-profile";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Where Apple / Google send a guest back on the website (Supabase OAuth, PKCE), on www or on a
 * business subdomain (middleware keeps /auth/* off the [business] rewrite). Same idea as the
 * MedSpa App's /auth/callback (CP-299). Swaps the one-time ?code for a session cookie, then:
 *   - phone, birthday and name on file (a returning guest)  → `next` (the app, or ?next)
 *   - anything missing (a new guest)                       → `finish` ("Almost done": phone + birthday)
 *   - anything failed → the business's sign-in with a short "didn't finish" note
 * `next` and `finish` must be paths on this site (safeRedirect), so the redirect can't be pointed elsewhere.
 * A name Apple/Google shared is saved first, so "Almost done" doesn't ask for it again.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = safeRedirect(url.searchParams.get("next"), "/join");
  const finish = safeRedirect(url.searchParams.get("finish"), next);
  // finish is "<base>/signup?finish=1"; the sign-in page sits next to it.
  const login = finish.replace(/\/signup(\?.*)?$/, "/login");
  const failed = () => NextResponse.redirect(new URL(login !== finish ? `${login}?error=social` : "/join", req.url));

  const code = url.searchParams.get("code");
  if (!code) return failed();
  const supabase = createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth/callback]", error?.message);
    return failed();
  }

  const user = data.user;
  const { data: p } = await supabase.from("profiles").select("full_name, phone, birthday").eq("id", user.id).maybeSingle();
  const prof = p as FinishProfile | null;
  if (!prof?.full_name?.trim()) {
    const name = sharedName(user);
    if (name) {
      await supabase.from("profiles").upsert({ id: user.id, full_name: name }, { onConflict: "id" });
      if (prof) prof.full_name = name;
    }
  }
  const go = needsFinish(prof ?? null) ? finish : next;
  return NextResponse.redirect(new URL(go, req.url));
}

/** The name Apple/Google shared, wherever Supabase put it. */
function sharedName(user: User): string {
  const bags: Record<string, unknown>[] = [
    (user.user_metadata ?? {}) as Record<string, unknown>,
    ...(user.identities ?? []).map((i) => (i.identity_data ?? {}) as Record<string, unknown>),
  ];
  for (const k of ["full_name", "name"]) {
    for (const b of bags) { const v = b[k]; if (typeof v === "string" && v.trim()) return v.trim(); }
  }
  const first = bags.map((b) => b.given_name).find((v) => typeof v === "string" && v.trim()) as string | undefined;
  const last = bags.map((b) => b.family_name).find((v) => typeof v === "string" && v.trim()) as string | undefined;
  return `${first ?? ""} ${last ?? ""}`.trim();
}
