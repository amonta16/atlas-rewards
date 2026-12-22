import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * CP-320 · The number someone just verified follows them to the account they already had.
 * `startPhoneMove` runs while they're signed in to the new, empty phone account; `finishPhoneMove`
 * once they're signed in to the older one. The database decides (cp320_phone_follows_account.sql):
 * it moves the number and removes the empty account, or changes nothing. Neither ever blocks
 * sign-in: a refusal or an error just leaves things as they were.
 */
export async function startPhoneMove(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("start_phone_move");
    return !error && typeof data === "string" ? data : null;
  } catch { return null; }
}

export async function finishPhoneMove(supabase: SupabaseClient, token: string | null | undefined): Promise<void> {
  if (!token) return;
  try {
    const { error } = await supabase.rpc("finish_phone_move", { p_token: token });
    if (error) console.error("[phone-move]", error.message);
  } catch (e) { console.error("[phone-move]", e); }
}
