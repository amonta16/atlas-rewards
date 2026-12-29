"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { socialProviders, socialSignIn, type SocialProvider } from "@/lib/social-login";

/** CP-333 · Google / Apple buttons. Renders nothing outside an app build that supports them. */
export function SocialButtons({ onSignedIn, onError, disabled }: {
  onSignedIn: (user: User) => void | Promise<void>; onError: (message: string | null) => void; disabled?: boolean;
}) {
  const [list, setList] = useState<SocialProvider[]>([]);
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  useEffect(() => { setList(socialProviders()); }, []);
  if (list.length === 0) return null;

  async function go(p: SocialProvider) {
    setBusy(p);
    onError(null);
    try {
      const r = await socialSignIn(p);
      if (r.kind === "signed-in") await onSignedIn(r.user);
      else if (r.kind === "error") onError(r.message);
    } catch (e) {
      console.error("[social-login]", e);
      onError("Sign-in didn't finish. Please try again.");
    } finally { setBusy(null); }
  }

  return (
    <div className="space-y-2.5">
      {list.map((p) => (
        <button key={p} type="button" disabled={disabled || !!busy} onClick={() => go(p)}
          className={`flex h-12 w-full items-center justify-center gap-2.5 rounded-xl text-[15px] font-semibold disabled:opacity-60 ${p === "apple" ? "bg-black text-white" : "border border-zinc-300 bg-white text-zinc-900"}`}>
          {p === "apple" ? <AppleMark /> : <GoogleMark />}
          {busy === p ? "Signing in…" : p === "apple" ? "Continue with Apple" : "Continue with Google"}
        </button>
      ))}
      <div className="flex items-center gap-3 py-1 text-[13px] text-zinc-500"><span className="h-px flex-1 bg-zinc-200" />or use your email<span className="h-px flex-1 bg-zinc-200" /></div>
    </div>
  );
}

function AppleMark() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M16.37 12.63c.02 2.5 2.19 3.33 2.21 3.34-.02.06-.35 1.18-1.14 2.35-.69 1-1.4 2-2.53 2.02-1.1.02-1.46-.65-2.73-.65-1.26 0-1.66.63-2.7.67-1.09.04-1.92-1.09-2.61-2.09-1.42-2.05-2.5-5.79-1.05-8.32a4.05 4.05 0 0 1 3.42-2.08c1.07-.02 2.08.72 2.73.72.65 0 1.88-.89 3.17-.76.54.02 2.05.22 3.02 1.64-.08.05-1.8 1.05-1.79 3.16M14.3 6.5c.57-.7.96-1.66.85-2.62-.82.03-1.82.55-2.41 1.24-.53.61-1 1.6-.87 2.54.92.07 1.85-.47 2.43-1.16" /></svg>;
}
function GoogleMark() {
  return <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>;
}
