import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * CP-319 · "Log back in" with Google/Apple is for people who already have an account, but Google
 * and Apple happily make a new one. A brand-new account = no phone anywhere, never joined a clinic
 * and not staff: it gets the phone step before it's let in, so every sign-up has a verified number.
 * Older accounts without a phone (they joined by email) have a clinic, so they pass.
 * If a lookup fails, let them in: never lock out a real patient.
 */
export async function needsPhone(supabase: SupabaseClient, user: { id: string; phone?: string | null }): Promise<boolean> {
  if (user.phone) return false;
  const [profile, clinics, staff] = await Promise.all([
    supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle(),
    supabase.from("business_memberships").select("id").eq("user_id", user.id).limit(1),
    supabase.from("business_users").select("user_id").eq("user_id", user.id).limit(1),
  ]);
  if (profile.error || clinics.error || staff.error) return false;
  return !(profile.data as { phone?: string | null } | null)?.phone && !clinics.data?.length && !staff.data?.length;
}
