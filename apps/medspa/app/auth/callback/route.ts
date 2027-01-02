import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@atlas/core/supabase/server";
import { providerProfile, e164 } from "@/lib/provider-profile";
import { finishPhoneMove, startPhoneMove } from "@/lib/phone-move";
import { discardNewAccount, isReturningAccount } from "@/lib/social-login-guard";

export const dynamic = "force-dynamic";

/** Carries the one-time phone move over the second trip to Google/Apple. Only this route reads it. */
const MOVE_COOKIE = "atlas_phone_move";
const moveCookie = (value: string, maxAge: number) => ({ name: MOVE_COOKIE, value, maxAge, path: "/auth/callback", httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" });

/**
 * CP-299 · Where Apple / Google send a patient back on the website (Supabase OAuth, PKCE).
 * Swaps the one-time ?code for a session cookie, then:
 *   - name on file (Google shares it; a returning patient has one) → the clinic (`next`)
 *   - no name yet (Apple can withhold it) → the clinic's sign-in, "Almost done" step, pre-filled
 *   - anything failed → the clinic's sign-in with a short "didn't finish" note
 *   - `login=1` (first screen, log in only) and no account to log in to → undone, "couldn't find an account"
 * `next` must be a path on this site, so the redirect can't be pointed elsewhere.
 *
 * CP-302 · `link=google|apple`: a patient who just verified their phone tapped "Continue with Google/Apple"
 * on "Almost done", which links that account to the phone one. Same steps; if it fails they're
 * still signed in by phone, so they go back to "Almost done" to type their name instead.
 * CP-319 · Except when that Google/Apple account already has an account here: then sign them in
 * to it (one more trip to the provider, without `link`, so it can't loop).
 * CP-320 · The phone they just verified goes with them (lib/phone-move.ts).
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const raw = url.searchParams.get("next") ?? "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
  const slug = next.split("/")[1] || "";
  const loginPath = slug ? `/${slug}/login` : "/find";
  const back = (extra: string) => NextResponse.redirect(new URL(slug ? `${loginPath}?next=${encodeURIComponent(next)}&${extra}` : "/find", req.url));

  const link = url.searchParams.get("link");
  const linking = !!link;
  const failed = linking ? "finish=1&error=link" : "error=signin";
  const code = url.searchParams.get("code");
  const supabase = createClient();
  if (!code) {
    if ((link === "google" || link === "apple") && url.searchParams.get("error_code") === "identity_already_exists") {
      const move = await startPhoneMove(supabase); // still signed in to the new phone account
      const { data: again } = await supabase.auth.signInWithOAuth({
        provider: link,
        options: { redirectTo: `${url.origin}/auth/callback?next=${encodeURIComponent(next)}${move ? "&move=1" : ""}`, scopes: link === "apple" ? "name email" : undefined },
      });
      if (again?.url) {
        const res = NextResponse.redirect(again.url);
        res.cookies.set(moveCookie(move ?? "", move ? 900 : 0));
        return res;
      }
    }
    return back(failed);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth/callback]", error?.message);
    return back(failed);
  }

  const user = data.user;
  // Log-in-only buttons on the first screen: no account to log in to → undo the one this made.
  if (url.searchParams.get("login") === "1" && !isReturningAccount(user)) {
    await discardNewAccount(supabase);
    return back("error=noaccount");
  }
  // Back from that second trip (move=1): their verified number moves to this account. The token is
  // only in the cookie, never the address, so a link can't put someone else's number here.
  const move = req.cookies.get(MOVE_COOKIE)?.value;
  if (move) {
    cookies().set(moveCookie("", 0));
    if (url.searchParams.get("move") === "1") await finishPhoneMove(supabase, move);
  }
  const { data: p } = await supabase.from("profiles").select("full_name, email, phone").eq("id", user.id).maybeSingle();
  const prof = p as { full_name?: string | null; email?: string | null; phone?: string | null } | null;
  if (!prof?.full_name?.trim()) {
    const info = providerProfile(user);
    const full = `${info.first} ${info.last}`.trim();
    if (full) {
      await supabase.from("profiles").upsert({ id: user.id, full_name: full, email: prof?.email || info.email || null });
    } else {
      return back("finish=1");
    }
  }
  // The verified phone onto the profile (the clinic's texts go there). Its own write: a number
  // already saved on another profile (PHONE_IN_USE) skips only this. (CP-297)
  const phone = e164(user.phone);
  if (phone && !prof?.phone) await supabase.from("profiles").update({ phone }).eq("id", user.id);
  return NextResponse.redirect(new URL(next, req.url));
}
