import type { User } from "@supabase/supabase-js";

/**
 * CP-333 · Google / Apple accounts in AE Rewards.
 *
 * Supabase joins a Google/Apple sign-in to the account that already has the same verified email,
 * so a returning guest keeps their points. Someone it can't match (new here, or Apple's
 * "Hide my email") gets a fresh account. Before that account can join a business it gives the same
 * details as the sign-up form; the phone number is what catches a guest who already has an
 * account under another email.
 */

/** Signs in with Google/Apple only: no email + password (or texted code) on the account. */
export function isSocialOnly(user: Pick<User, "app_metadata">): boolean {
  const m = user.app_metadata ?? {};
  const list = Array.isArray(m.providers) && m.providers.length ? (m.providers as string[]) : m.provider ? [m.provider] : [];
  return list.length > 0 && list.every((p) => p === "google" || p === "apple");
}

/** Must this account fill in its details (phone, birthday) before joining a business? */
export function needsSignupDetails(user: Pick<User, "app_metadata">, phone: string | null | undefined): boolean {
  return isSocialOnly(user) && !phone?.trim();
}
