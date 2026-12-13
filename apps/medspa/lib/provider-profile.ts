import type { User } from "@supabase/supabase-js";

/**
 * CP-302 · The name and email Apple/Google shared, wherever Supabase put them.
 * A plain Google/Apple sign-in puts them in user_metadata; linking one to a phone account
 * (phone first, then "Continue with Google") leaves them on the linked identity instead.
 */
export function providerProfile(user: User): { first: string; last: string; email: string } {
  const bags: Record<string, unknown>[] = [
    (user.user_metadata ?? {}) as Record<string, unknown>,
    ...(user.identities ?? []).filter((i) => i.provider === "google" || i.provider === "apple").map((i) => (i.identity_data ?? {}) as Record<string, unknown>),
  ];
  const pick = (k: string) => {
    for (const b of bags) { const v = b[k]; if (typeof v === "string" && v.trim()) return v.trim(); }
    return "";
  };
  const full = pick("full_name") || pick("name");
  return {
    first: pick("given_name") || full.split(" ")[0] || "",
    last: pick("family_name") || full.split(" ").slice(1).join(" ") || "",
    email: user.email || pick("email"),
  };
}

/** auth.users keeps the phone without "+"; profiles keep it as +1XXXXXXXXXX. */
export function e164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  return phone.startsWith("+") ? phone : `+${phone}`;
}
