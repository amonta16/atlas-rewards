/**
 * "Sign in with Apple / Google" for guests of a venue (Flippo's and every other Atlas Rewards
 * business). Same design as the MedSpa App (apps/medspa/lib/social-login.ts, CP-299):
 *
 *  - Website (Safari, Chrome): Supabase OAuth redirect → /auth/callback swaps the code for a session.
 *  - Atlas Rewards app (iPhone, Android): Google blocks its sign-in inside app web views and Apple
 *    sign-in on iPhone is a system sheet, so the native plugin (@capgo/capacitor-social-login, in
 *    native/venues-shell) gets an ID token and supabase.auth.signInWithIdToken() turns it into a
 *    session. A one-time nonce rides along: the plugin gets its SHA-256, Supabase gets the raw value
 *    and checks they match, so a captured token can't be replayed.
 *
 * Which buttons show (Google always on top, Apple right under it: App Store guideline 4.8):
 *  - website: Google + Apple, each once switched on (lib/social-settings.ts); no Apple on Android phones
 *  - iPhone app: Google + Apple, only in builds that have the plugin
 *  - Android app: Google only (Apple on Android needs its own server callback; Play doesn't ask for it)
 * Older app builds without the plugin show neither, so nobody taps a button that can't work.
 *
 * The web app talks to the plugin through registerPlugin() instead of importing its npm package:
 * this app is on @capacitor/core 7 and the plugin's JS wants 8; the bridge call is the same.
 *
 * Public client ids (not secrets): NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID, NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { createClient } from "@/lib/supabase/client";
import { needsFinish, type FinishProfile } from "@/lib/social-profile";

export type SocialProvider = "apple" | "google";
export type SocialEnabled = { apple: boolean; google: boolean };

const GOOGLE_WEB = process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
const GOOGLE_IOS = process.env.NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "";
/** On iPhone the Apple "client id" is just the app's bundle id. */
const APPLE_BUNDLE_ID = "com.atlasengine.rewards";

type Profile = { givenName?: string | null; familyName?: string | null; email?: string | null };
type LoginResult = { provider: string; result: { idToken?: string | null; profile?: Profile } };
/** The part of @capgo/capacitor-social-login 8.x this app uses. */
interface SocialLoginPlugin {
  initialize(o: {
    google?: { webClientId: string; iOSClientId?: string; iOSServerClientId?: string; mode?: "online" | "offline"; skipAuthOnlyAuthorizationAfterSignIn?: boolean };
    apple?: { clientId: string };
  }): Promise<void>;
  login(o: { provider: SocialProvider; options: { scopes?: string[]; nonce?: string } }): Promise<LoginResult>;
}
let plugin: SocialLoginPlugin | null = null;
function socialLogin(): SocialLoginPlugin {
  return (plugin ??= registerPlugin<SocialLoginPlugin>("SocialLogin"));
}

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
    // Apple may show alone (guideline 4.8 asks for Apple whenever Google is offered, not the reverse).
    if (enabled.google && GOOGLE_IOS && GOOGLE_WEB) out.push("google");
    if (enabled.apple) out.push("apple");
  } else if (enabled.google && GOOGLE_WEB) {
    out.push("google");
  }
  return out;
}

export type SocialResult =
  | { kind: "redirect" }
  | { kind: "signed-in"; userId: string; name: string }
  | { kind: "cancelled" }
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

function isCancel(e: unknown): boolean {
  const m = String((e as { message?: string; code?: string })?.message ?? (e as { code?: string })?.code ?? e).toLowerCase();
  return /cancel|dismiss|aborted|\b1001\b|\b12501\b/.test(m);
}

const DIDNT_FINISH = "Sign-in didn't finish. Please try again.";

/**
 * Start sign-in. `next` is where a finished account goes; `finish` is this business's
 * "Almost done" page (the signup page with ?finish=1), for a guest with no phone or birthday yet.
 * Both are paths on this site. On the website this navigates away (kind "redirect"); in the app it
 * resolves with the signed-in user (and the name Apple/Google shared: Apple shares it only the
 * first time someone signs in to the app).
 */
export async function socialSignIn(provider: SocialProvider, next: string, finish: string): Promise<SocialResult> {
  const supabase = createClient();
  const p = platform();

  if (p === "web") {
    const redirectTo = `${location.origin}/auth/callback?next=${encodeURIComponent(next)}&finish=${encodeURIComponent(finish)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo, scopes: provider === "apple" ? "name email" : undefined },
    });
    return error ? { kind: "error", message: error.message } : { kind: "redirect" };
  }

  try {
    const SocialLogin = socialLogin();
    const raw = randomNonce();
    const hashed = await sha256Hex(raw);
    let res: LoginResult;
    if (provider === "google") {
      await SocialLogin.initialize({
        // Android: skip the extra "authorize" round (only the ID token is needed); it can hang on a stock BridgeActivity.
        google: { webClientId: GOOGLE_WEB, iOSClientId: GOOGLE_IOS || undefined, iOSServerClientId: GOOGLE_WEB, mode: "online", skipAuthOnlyAuthorizationAfterSignIn: true },
      });
      // Android rejects a scopes list on a stock BridgeActivity (email + profile come by default).
      const options = p === "ios" ? { scopes: ["email", "profile"], nonce: hashed } : { nonce: hashed };
      res = await SocialLogin.login({ provider: "google", options });
    } else {
      await SocialLogin.initialize({ apple: { clientId: APPLE_BUNDLE_ID } });
      res = await SocialLogin.login({ provider: "apple", options: { scopes: ["name", "email"], nonce: hashed } });
    }
    const idToken = res.result?.idToken ?? null;
    if (!idToken) return { kind: "error", message: DIDNT_FINISH };
    const { data, error } = await supabase.auth.signInWithIdToken({ provider, token: idToken, nonce: raw });
    if (error || !data.user) return { kind: "error", message: error?.message ?? DIDNT_FINISH };
    const prof = res.result?.profile;
    const name = `${prof?.givenName ?? ""} ${prof?.familyName ?? ""}`.trim();
    return { kind: "signed-in", userId: data.user.id, name };
  } catch (e) {
    if (isCancel(e)) return { kind: "cancelled" };
    console.error("[social-login]", e);
    return { kind: "error", message: DIDNT_FINISH };
  }
}

/**
 * After an app sign-in: save the name Apple/Google shared when the profile has none, then say
 * where to go. A guest without a phone or birthday on file goes to "Almost done" first, so the
 * one-account-per-phone rule (CP-59) and birthday rewards (CP-46) still hold for them.
 */
export async function afterSocialSignIn(userId: string, sharedName: string, next: string, finish: string): Promise<string> {
  const supabase = createClient();
  const { data } = await supabase.from("profiles").select("full_name, phone, birthday").eq("id", userId).maybeSingle();
  const prof = data as FinishProfile | null;
  if (!prof?.full_name?.trim() && sharedName) {
    const { error } = await supabase.from("profiles").upsert({ id: userId, full_name: sharedName }, { onConflict: "id" });
    if (!error && prof) prof.full_name = sharedName;
  }
  return needsFinish(prof) ? finish : next;
}
