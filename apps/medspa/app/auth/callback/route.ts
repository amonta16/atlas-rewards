import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@atlas/core/supabase/server";

export const dynamic = "force-dynamic";

/**
 * CP-299 · Where Apple / Google send a patient back on the website (Supabase OAuth, PKCE).
 * Swaps the one-time ?code for a session cookie, then:
 *   - name on file (Google shares it; a returning patient has one) → the clinic (`next`)
 *   - no name yet (Apple can withhold it) → the clinic's sign-in, "Almost done" step, pre-filled
 *   - anything failed → the clinic's sign-in with a short "didn't finish" note
 * `next` must be a path on this site, so the redirect can't be pointed elsewhere.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const raw = url.searchParams.get("next") ?? "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
  const slug = next.split("/")[1] || "";
  const loginPath = slug ? `/${slug}/login` : "/find";
  const back = (extra: string) => NextResponse.redirect(new URL(slug ? `${loginPath}?next=${encodeURIComponent(next)}&${extra}` : "/find", req.url));

  const code = url.searchParams.get("code");
  if (!code) return back("error=signin");

  const supabase = createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth/callback]", error?.message);
    return back("error=signin");
  }

  const user = data.user;
  const { data: p } = await supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle();
  const prof = p as { full_name?: string | null; email?: string | null } | null;
  if (!prof?.full_name?.trim()) {
    const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
    const full = (meta.full_name || meta.name || "").trim();
    if (full) {
      await supabase.from("profiles").upsert({ id: user.id, full_name: full, email: prof?.email || user.email || null });
    } else {
      return back("finish=1");
    }
  }
  return NextResponse.redirect(new URL(next, req.url));
}
