import type { User } from "@supabase/supabase-js";
import type { createClient } from "@atlas/core/supabase/server";

/**
 * Log-in-only Apple / Google (the first screen's "Already have an account?" buttons).
 *
 * New patients always sign up with their phone number first. But Supabase creates an account
 * the moment an Apple/Google sign-in has none, so a tap from someone without an account would
 * quietly open a new one with no phone. This tells the two apart and undoes that new account.
 *
 * Returning account = any of:
 *   - a verified phone on it (signed up by phone; Google/Apple linked on "Almost done")
 *   - an email + password sign-in on it (the email door; Google with the same email joins it)
 *   - made more than a few minutes ago (older Google/Apple-only accounts, from before phone-first)
 * Anything else was made by this very tap: it's deleted through delete_my_account() (the same
 * guarded function as Profile → Delete my account: own account only, never staff) and signed out.
 */
const FRESH_MS = 5 * 60_000;

export function isReturningAccount(user: User): boolean {
  if (user.phone) return true;
  if ((user.identities ?? []).some((i) => i.provider === "email" || i.provider === "phone")) return true;
  const made = Date.parse(user.created_at);
  return !Number.isFinite(made) || Date.now() - made > FRESH_MS;
}

/** Deletes the account this sign-in just created, and signs out. */
export async function discardNewAccount(supabase: ReturnType<typeof createClient>): Promise<void> {
  const { error } = await supabase.rpc("delete_my_account");
  if (error) console.error("[social login-only] couldn't remove the new account:", error.message);
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
}
