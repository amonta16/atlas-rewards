/** Shared by the server callback and the app sign-in (lib/social-login.ts). */
export type FinishProfile = { full_name?: string | null; phone?: string | null; birthday?: string | null };

/** Missing what the sign-up form always asks for (phone, birthday) or a name: go to "Almost done". */
export function needsFinish(prof: FinishProfile | null): boolean {
  return !prof?.phone?.trim() || !prof?.birthday || !prof?.full_name?.trim();
}
