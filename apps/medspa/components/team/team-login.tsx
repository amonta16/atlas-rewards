"use client";
/**
 * CP-293 · Atlas Team sign-in. Same staff accounts as the front desk
 * (email + password), but not tied to one clinic: after sign-in the team
 * page lists the clinics this person works at.
 */
import { useState } from "react";
import { PasswordField } from "@/components/password-field";
import { useRouter } from "next/navigation";
import { createClient } from "@atlas/core/supabase/client";

export function TeamLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setBusy(false); setError(/invalid/i.test(error.message) ? "That email and password don't match." : error.message); return; }
    router.refresh();
  }

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-[#F4F5F7] px-6 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <form onSubmit={submit} className="w-full max-w-[400px] rounded-[28px] bg-white p-8 shadow-[0_24px_60px_-30px_rgba(23,27,38,.35)]">
        <TeamMark />
        <h1 className="mt-6 text-center text-[24px] font-semibold tracking-[-0.02em]">Sign in to your clinic</h1>
        <p className="mt-1.5 text-center text-[14px] text-sub">The same email and password as the front desk.</p>
        <input className="field mt-7" type="email" inputMode="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <PasswordField className="mt-3" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="mt-3 text-center text-[14px] text-red-600">{error}</p>}
        <button type="submit" className="btn-ink mt-5" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="mt-5 text-center text-[13px] leading-snug text-sub">No account yet? Ask your clinic manager to add you under Front desk → Team.</p>
      </form>
    </div>
  );
}

/** The Atlas Team mark: Atlas's icon with "Team" under it (not a clinic's brand). */
export function TeamMark() {
  return (
    <div className="flex flex-col items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/atlas-icon-512.png" alt="" className="h-14 w-14 rounded-[16px] shadow-[0_8px_20px_-12px_rgba(23,27,38,.5)]" />
      <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-faint">Atlas Team</p>
    </div>
  );
}
