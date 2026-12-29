/**
 * CP-333 · "Continue with Google / Apple" in the AE Rewards app (native/venues-shell 1.1+).
 *
 * App only. The phone's own Google/Apple sheet gives an ID token, and signInWithIdToken() turns it
 * into a session. A one-time nonce rides along (the sheet gets its SHA-256, Supabase the raw value),
 * so a captured token can't be replayed.
 *
 * The website doesn't show the buttons: Supabase's website sign-in is set up under the MedSpa App's
 * name, and the two apps must not look linked.
 *
 * Buttons stay hidden until all of these are true, so nobody taps one that can't work:
 *   - the installed build has the plugin (1.0 doesn't)
 *   - Google: NEXT_PUBLIC_REWARDS_GOOGLE_WEB_CLIENT_ID (+ _IOS_CLIENT_ID on iPhone)
 *   - Apple (iPhone only): NEXT_PUBLIC_REWARDS_APPLE_SIGNIN=on
 * Setup: docs/REWARDS_APP_1_1.md. The client ids are public, not secrets.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export type SocialProvider = "google" | "apple";

const GOOGLE_WEB = process.env.NEXT_PUBLIC_REWARDS_GOOGLE_WEB_CLIENT_ID ?? "";
const GOOGLE_IOS = process.env.NEXT_PUBLIC_REWARDS_GOOGLE_IOS_CLIENT_ID ?? "";
const APPLE_ON = process.env.NEXT_PUBLIC_REWARDS_APPLE_SIGNIN === "on";
const BUNDLE_ID = "com.atlasengine.rewards";

type LoginResult = { result: { idToken?: string | null; profile?: { givenName?: string | null; familyName?: string | null } } };
type SocialLoginPlugin = {
  initialize(o: Record<string, unknown>): Promise<void>;
  login(o: { provider: SocialProvider; options: Record<string, unknown> }): Promise<LoginResult>;
};
/** @capgo/capacitor-social-login, installed in the app shell; the site only needs the bridge to it. */
const SocialLogin = registerPlugin<SocialLoginPlugin>("SocialLogin");

export function socialProviders(): SocialProvider[] {
  let platform = "web";
  try {
    platform = Capacitor.getPlatform();
    if (platform === "web" || !Capacitor.isPluginAvailable("SocialLogin")) return [];
  } catch { return []; }
  if (platform === "android") return GOOGLE_WEB ? ["google"] : [];
  // App Review 4.8: an iPhone app that offers Google must offer Apple too.
  if (!APPLE_ON) return [];
  return GOOGLE_WEB && GOOGLE_IOS ? ["apple", "google"] : ["apple"];
}

export type SocialResult =
  | { kind: "signed-in"; user: User }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

const hex = (a: Uint8Array) => Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("");
const FAILED = "Sign-in didn't finish. Please try again.";
/** Apple shares the name only the first time, so keep it for the details step. */
const NAME_KEY = "atlas_social_name";
export function sharedName(): string {
  try { return sessionStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
}

export async function socialSignIn(provider: SocialProvider): Promise<SocialResult> {
  try {
    const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
    const nonce = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))));
    const ios = Capacitor.getPlatform() === "ios";
    await SocialLogin.initialize(provider === "google"
      ? { google: { webClientId: GOOGLE_WEB, ...(GOOGLE_IOS ? { iOSClientId: GOOGLE_IOS } : {}), iOSServerClientId: GOOGLE_WEB, mode: "online", skipAuthOnlyAuthorizationAfterSignIn: true } }
      : { apple: { clientId: BUNDLE_ID } });
    // Android refuses a scopes list on a stock activity; email and profile come by default.
    const scopes = provider === "apple" ? ["name", "email"] : ios ? ["email", "profile"] : null;
    const { result } = await SocialLogin.login({ provider, options: { nonce, ...(scopes ? { scopes } : {}) } });
    if (!result?.idToken) return { kind: "error", message: FAILED };

    const { data, error } = await createClient().auth.signInWithIdToken({ provider, token: result.idToken, nonce: raw });
    if (error || !data.user) {
      console.error("[social-login]", error?.message);
      return { kind: "error", message: FAILED };
    }
    const name = `${result.profile?.givenName ?? ""} ${result.profile?.familyName ?? ""}`.trim();
    try { if (name) sessionStorage.setItem(NAME_KEY, name); } catch { /* ignore */ }
    return { kind: "signed-in", user: data.user };
  } catch (e) {
    const m = `${(e as { message?: string })?.message ?? ""} ${(e as { code?: string })?.code ?? ""}`;
    if (/cancel|dismiss|aborted|\b1001\b|\b12501\b/i.test(m)) return { kind: "cancelled" };
    console.error("[social-login]", e);
    return { kind: "error", message: FAILED };
  }
}
