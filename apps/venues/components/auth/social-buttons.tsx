"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { afterSocialSignIn, socialProviders, socialSignIn, type SocialEnabled, type SocialProvider } from "@/lib/social-login";

/**
 * "Sign in with Google / Apple" (log-in screen) and "Sign up with Google / Apple" (sign-up form),
 * above the email form, with an "or" line under them. Renders nothing when this device or business
 * gets no buttons (lib/social-settings.ts + socialProviders), so the screens look exactly as before.
 *
 * Apple's look follows its guidelines: black, Apple logo, same size as Google's. Apple and Google
 * each allow only "Sign up with", "Sign in with" or "Continue with".
 *
 * `next`: where a returning guest goes. `finish`: this business's "Almost done" page, for a guest
 * with no phone or birthday yet (lib/social-login.ts afterSocialSignIn, app/auth/callback).
 */
export function SocialButtons({ social, verb, next, finish, orText, onBusy }: {
  social: SocialEnabled;
  verb: "Sign in with" | "Sign up with";
  next: string;
  finish: string;
  orText: string;
  onBusy?: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Decided on the device: the app shows only the buttons its build can do.
  useEffect(() => { setProviders(socialProviders(social)); }, [social.apple, social.google]); // eslint-disable-line react-hooks/exhaustive-deps

  // Website: Back from Google's page can restore this one as it was left, buttons still off.
  useEffect(() => {
    const wake = (e: PageTransitionEvent) => { if (e.persisted) { setBusy(false); onBusy?.(false); } };
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, [onBusy]);

  if (providers.length === 0) return null;

  async function pick(provider: SocialProvider) {
    setBusy(true); onBusy?.(true); setError(null);
    const r = await socialSignIn(provider, next, finish);
    if (r.kind === "redirect") return; // the website leaves for Apple/Google
    if (r.kind === "signed-in") {
      const go = await afterSocialSignIn(r.userId, r.name, next, finish);
      router.replace(go);
      router.refresh();
      return;
    }
    setBusy(false); onBusy?.(false);
    if (r.kind === "error") setError(r.message);
  }

  return (
    <div className="mt-6">
      <div className="space-y-3">
        {providers.map((p) => p === "apple" ? (
          <button key={p} type="button" disabled={busy} onClick={() => pick(p)}
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-black text-[15px] font-semibold text-white transition active:scale-[0.99] disabled:opacity-60">
            <svg viewBox="0 0 17 20" className="-mt-0.5 h-[18px] w-[15px]" fill="currentColor" aria-hidden><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.8 1.3 10.3.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.2ZM11.6 3.1c.7-.9 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4Z" /></svg>
            {verb} Apple
          </button>
        ) : (
          <button key={p} type="button" disabled={busy} onClick={() => pick(p)}
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-zinc-200 bg-white text-[15px] font-semibold text-zinc-900 transition hover:bg-zinc-50 active:scale-[0.99] disabled:opacity-60">
            <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44Z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5Z" /></svg>
            {verb} Google
          </button>
        ))}
      </div>
      {error && <p className="mt-3 text-center text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex items-center gap-3 text-xs text-zinc-400" aria-hidden>
        <span className="h-px flex-1 bg-zinc-200" />{orText}<span className="h-px flex-1 bg-zinc-200" />
      </div>
    </div>
  );
}
