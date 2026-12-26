/**
 * CP-299 · "Continue with Apple / Google" for patients.
 *
 * Two roads to the same Supabase session:
 *  - Website (Safari, Chrome): Supabase OAuth redirect → /auth/callback exchanges the code.
 *  - MedSpa App (iPhone, Android): Google blocks its sign-in inside app web views and
 *    Apple sign-in on iPhone is a system sheet, so the native plugin
 *    (@capgo/capacitor-social-login, in native/medspa-shell) gets an ID token and
 *    supabase.auth.signInWithIdToken() turns it into a session. A one-time nonce rides
 *    along: the plugin gets its SHA-256, Supabase gets the raw value and checks they match,
 *    so a captured token can't be replayed.
 *
 * Where each button shows (Google always on top):
 *  - website: Google + Apple, each only once switched on in Supabase; no Apple on Android phones
 *  - iPhone app: Google + Apple, only in builds that have the plugin
 *  - Android app: Google only (Apple on Android needs its own server callback; Play doesn't ask for it)
 * Older app builds without the plugin show neither, so nobody taps a button that can't work.
 *
 * CP-302 · Phone comes first. After the texted code, "Almost done" offers Google/Apple to fill in
 * the name and email: that LINKS the provider to the phone account (supabase.auth.linkIdentity,
 * needs "Allow manual linking" on in Supabase), so the patient keeps one account with a verified
 * phone, and can sign in with Google/Apple next time too.
 *
 * CP-319 · If that Google/Apple account already belongs to an account here, linking is refused
 * ("identity_already_exists"). They just proved it's theirs, so sign them in to it instead of
 * stopping on an error: here for the app, in /auth/callback for the website. CP-320: the number
 * they just verified moves to that account too (lib/phone-move.ts).
 *
 * Public client ids (not secrets): NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID, NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID.
 */
import { Capacitor } from "@capacitor/core";
import { createClient } from "@atlas/core/supabase/client";
import { finishPhoneMove, startPhoneMove } from "@/lib/phone-move";

export type SocialProvider = "apple" | "google";
export type SocialEnabled = { apple: boolean; google: boolean };

const GOOGLE_WEB = process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
const GOOGLE_IOS = process.env.NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "";
/** On iPhone the Apple "client id" is just the app's bundle id. */
const APPLE_BUNDLE_ID = "com.atlasengine.medspa";

function platform(): "ios" | "android" | "web" {
  try {
    const p = Capacitor.getPlatform();
    return p === "ios" || p === "android" ? p : "web";
  } catch { return "web"; }
}

function hasPlugin(): boolean {
  try { return Capacitor.isPluginAvailable("SocialLogin"); } catch { return false; }
}

function isAndroidBrowser(): boolean {
  try { return /android/i.test(navigator.userAgent); } catch { return false; }
}

/** Which buttons to show here, in order: Google first, Apple under it. */
export function socialProviders(enabled: SocialEnabled): SocialProvider[] {
  const p = platform();
  const out: SocialProvider[] = [];
  if (p === "web") {
    if (enabled.google) out.push("google");
    if (enabled.apple && !isAndroidBrowser()) out.push("apple");
    return out;
  }
  if (!hasPlugin()) return out;
  if (p === "ios") {
    if (enabled.google && GOOGLE_IOS && GOOGLE_WEB) out.push("google");
    if (enabled.apple) out.push("apple");
  } else if (enabled.google && GOOGLE_WEB) {
    out.push("google");
  }
  return out;
}

export type SocialResult =
  | { kind: "redirect" }
  | { kind: "signed-in"; userId: string; first: string; last: string; email: string }
  | { kind: "cancelled" }
  /** loginOnly, and that Apple/Google account had no account here (the new one was undone). */
  | { kind: "no-account" }
  | { kind: "error"; message: string };

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomNonce(): string {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Supabase: this Google/Apple account is already on another account here. */
export function isTaken(e: { code?: string; message?: string }): boolean {
  return e.code === "identity_already_exists" || /already linked to another user/i.test(e.message ?? "");
}

function isCancel(e: unknown): boolean {
  const m = String((e as { message?: string; code?: string })?.message ?? (e as { code?: string })?.code ?? e).toLowerCase();
  return /cancel|dismiss|aborted|\b1001\b|\b12501\b/.test(m);
}

/**
 * Start sign-in. On the website this navigates away (kind "redirect"); in the app it resolves
 * with the signed-in user and whatever name/email the provider shared (Apple shares the name
 * only the first time someone signs in to the app).
 */
export async function socialSignIn(provider: SocialProvider, next: string, opts: { link?: boolean; loginOnly?: boolean } = {}): Promise<SocialResult> {
  const supabase = createClient();
  const p = platform();
  const link = !!opts.link;
  // Log-in-only (first screen): an Apple/Google account with no account here is turned away
  // (lib/social-login-guard.ts): on the website by /auth/callback, in the app by the check below.
  const loginOnly = !link && !!opts.loginOnly;

  if (p === "web") {
    const redirectTo = `${location.origin}/auth/callback?next=${encodeURIComponent(next)}${link ? `&link=${provider}` : ""}${loginOnly ? "&login=1" : ""}`;
    const options = { redirectTo, scopes: provider === "apple" ? "name email" : undefined };
    const { error } = link
      ? await supabase.auth.linkIdentity({ provider, options })
      : await supabase.auth.signInWithOAuth({ provider, options });
    return error ? { kind: "error", message: error.message } : { kind: "redirect" };
  }

  try {
    const { SocialLogin } = await import("@capgo/capacitor-social-login");
    const raw = randomNonce();
    const hashed = await sha256Hex(raw);
    let idToken: string | null = null;
    let first = "", last = "", email = "";

    if (provider === "google") {
      await SocialLogin.initialize({
        // Android: skip the extra "authorize" round (we only need the ID token); it can hang on a stock BridgeActivity.
        google: { webClientId: GOOGLE_WEB, iOSClientId: GOOGLE_IOS || undefined, iOSServerClientId: GOOGLE_WEB, mode: "online", skipAuthOnlyAuthorizationAfterSignIn: true },
      });
      // Android rejects a scopes list on a stock BridgeActivity (email + profile come by default).
      const options = p === "ios" ? { scopes: ["email", "profile"], nonce: hashed } : { nonce: hashed };
      const res = await SocialLogin.login({ provider: "google", options });
      const r = res.result as { idToken?: string | null; profile?: { givenName?: string | null; familyName?: string | null; email?: string | null } };
      idToken = r.idToken ?? null;
      first = r.profile?.givenName ?? ""; last = r.profile?.familyName ?? ""; email = r.profile?.email ?? "";
    } else {
      await SocialLogin.initialize({ apple: { clientId: APPLE_BUNDLE_ID } });
      const res = await SocialLogin.login({ provider: "apple", options: { scopes: ["name", "email"], nonce: hashed } });
      const r = res.result as { idToken?: string | null; profile?: { givenName?: string | null; familyName?: string | null; email?: string | null } };
      idToken = r.idToken ?? null;
      first = r.profile?.givenName ?? ""; last = r.profile?.familyName ?? ""; email = r.profile?.email ?? "";
    }

    if (!idToken) return { kind: "error", message: "Sign-in didn't finish. Please try again." };
    const signIn = () => supabase.auth.signInWithIdToken({ provider, token: idToken as string, nonce: raw });
    let { data, error } = link ? await supabase.auth.linkIdentity({ provider, token: idToken, nonce: raw }) : await signIn();
    if (link && error && isTaken(error)) {
      const move = await startPhoneMove(supabase); // still signed in to the new phone account
      ({ data, error } = await signIn());
      if (!error) await finishPhoneMove(supabase, move);
    }
    if (error || !data.user) return { kind: "error", message: error?.message ?? "Sign-in didn't finish. Please try again." };
    if (loginOnly) {
      const check = await fetch("/api/account/social-login-check", { method: "POST" }).then((r) => r.json()).catch(() => null) as { returning?: boolean } | null;
      if (!check) { await supabase.auth.signOut({ scope: "local" }).catch(() => {}); return { kind: "error", message: "Sign-in didn't finish. Please try again." }; }
      if (!check.returning) { await supabase.auth.signOut({ scope: "local" }).catch(() => {}); return { kind: "no-account" }; }
    }
    return { kind: "signed-in", userId: data.user.id, first, last, email: email || data.user.email || "" };
  } catch (e) {
    if (isCancel(e)) return { kind: "cancelled" };
    console.error("[social-login]", e);
    return { kind: "error", message: "Sign-in didn't finish. Please try again." };
  }
}
