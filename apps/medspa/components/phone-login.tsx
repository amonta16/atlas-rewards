"use client";
/**
 * Phone + texted code, Dermis style. Three short steps:
 *   1. phone number  →  Supabase sends a 6-digit code by SMS (Twilio)
 *   2. the code      →  verifyOtp signs the patient in
 *   3. their name    →  only the first time (profiles.full_name is empty), with their email
 *      (CP-272: profiles.email is where the clinic's email automations send: receipts, rewards, offers)
 * The example clinic fakes steps 1–2 so a sales demo works without SMS.
 *
 * CP-319: nobody gets stuck. The first screen is for both: new people type their phone, and under
 * "or log back in" are Google, Apple and email for people who have an account. A brand-new person
 * who taps Google/Apple there is asked for their phone before they're let in (addPhone,
 * lib/needs-phone.ts). Every later step has a Back button, and Google/Apple on step 3 signs in to
 * an account that already exists instead of refusing it.
 *
 * CP-302: sign-ups always verify a phone. On step 3, after the code, Apple/Google fill in the
 * name + email; that links them to the phone account (see lib/social-login.ts).
 *
 * Email + password is the other door: it's the only one until text sign-in is
 * switched on (textOn), and it stays available afterwards, because a patient
 * who joined with email keeps their points only on that same account.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@atlas/core/supabase/client";
import { markSignedIn } from "@/lib/push-client";
import { Wordmark } from "./chrome";
import { PasswordField } from "@/components/password-field";
import { socialProviders, socialSignIn, type SocialEnabled, type SocialProvider } from "@/lib/social-login";
import { nativeClipboard, waitForTextedCode } from "@/lib/sms-code";
import { needsPhone } from "@/lib/needs-phone";

/** Filled in by /auth/callback when someone came back from Apple/Google without a name on file. */
export type FinishInfo = { first: string; last: string; email: string };

type Step = "phone" | "code" | "name" | "email";
const RESEND_SECONDS = 60; // Supabase allows one code per number per minute.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Set on this device after any sign-in. Without it the email door opens on "Create your account":
 *  someone who just scanned the clinic's QR code is almost always new. */
const HAS_ACCOUNT_KEY = "atlas:has-account";

export function PhoneLogin({ slug, clinicName, logoUrl, next, demo, textOn, social = { apple: false, google: false }, finish = null, addPhone = false, previewSocial = false }: { slug: string; clinicName: string; logoUrl: string | null; next: string; demo: boolean; textOn: boolean; social?: SocialEnabled; finish?: FinishInfo | null; addPhone?: boolean; previewSocial?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(addPhone ? "phone" : finish ? "name" : textOn ? "phone" : "email");
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  const [isNew, setIsNew] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [digits, setDigits] = useState("");
  const [code, setCode] = useState("");
  const [first, setFirst] = useState(finish?.first ?? "");
  const [last, setLast] = useState(finish?.last ?? "");
  const [mail, setMail] = useState(finish?.email ?? "");
  const [busy, setBusy] = useState(false);
  /** Google/Apple is open (so the phone button doesn't say "Sending…"). */
  const [picking, setPicking] = useState(false);
  /** Signed in with a brand-new Google/Apple account: the phone + code steps add a number to it. */
  const [adding, setAdding] = useState(addPhone);
  /** That number already had an account, so the code signs in to that one. */
  const [found, setFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  /** Holds the keyboard open while the code is being sent. A phone only opens its keyboard for a focus
   *  made during the tap itself; after the network wait, focusing the code box alone would leave the
   *  keyboard shut, and the "From Messages" code above it would never show. Moving focus from an
   *  already-focused box keeps it up. */
  const keepRef = useRef<HTMLInputElement>(null);
  /** Which send we're waiting on: a code for an earlier number, or after Back, is ignored. */
  const sendRef = useRef(0);
  const e164 = `+1${digits}`;

  useEffect(() => {
    try { if (!localStorage.getItem(HAS_ACCOUNT_KEY)) setIsNew(true); } catch { /* private mode: keep Log in */ }
    // Decided on the device: the app shows only the buttons its build can do (CP-299).
    // previewSocial: local dev only, so the demo clinic can show the buttons for a look.
    if (!demo || previewSocial) setProviders(socialProviders(social));
  }, [demo, previewSocial, social.apple, social.google]); // eslint-disable-line react-hooks/exhaustive-deps

  // Website: Back from Google's page can restore this one as it was left, buttons still off.
  useEffect(() => {
    const wake = (e: PageTransitionEvent) => { if (e.persisted) { setBusy(false); setPicking(false); } };
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, []);

  /** Log back in with Apple/Google, or — after the phone code — link one to fill in the name
   *  and email (CP-302). */
  async function continueWith(provider: SocialProvider) {
    const link = step === "name";
    setBusy(true); setPicking(true); setError(null);
    const r = await socialSignIn(provider, next, { link });
    if (r.kind !== "redirect") setPicking(false);
    if (r.kind === "redirect") return; // the website leaves for Apple/Google
    if (r.kind === "cancelled") { setBusy(false); return; }
    if (r.kind === "error") { setBusy(false); setError(link ? linkFriendly(provider) : r.message); return; }
    if (link) {
      // Signed in to an account they already had: it has a name, so they're finished.
      const { data: have } = await createClient().from("profiles").select("full_name").eq("id", r.userId).maybeSingle();
      if ((have as { full_name?: string | null } | null)?.full_name?.trim()) return done();
      const f = r.first || first, l = r.last || last, m = mail.trim() || r.email;
      setFirst(f); setLast(l); setMail(m);
      if (f.trim() && EMAIL_RE.test(m.trim())) return saveName(f, l, m);
      setBusy(false); return; // Apple kept the name back: they type the rest
    }
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const { data: p } = await supabase.from("profiles").select("full_name, email").eq("id", r.userId).maybeSingle();
    const prof = p as { full_name?: string | null; email?: string | null } | null;
    const newHere = textOn && await needsPhone(supabase, { id: r.userId, phone: session?.user.phone });
    if (prof?.full_name?.trim() && !newHere) return done();
    setFirst(r.first); setLast(r.last); setMail(prof?.email || r.email);
    setBusy(false);
    if (newHere) { setAdding(true); setStep("phone"); } else setStep("name");
  }

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode() {
    setBusy(true); setError(null);
    // Android app: listening starts before the send, so a fast text isn't missed.
    const send = ++sendRef.current;
    waitForTextedCode().then((v) => { if (v && send === sendRef.current) { setCode(v); verify(v); } });
    if (!demo) {
      const auth = createClient().auth;
      let error: { message: string; code?: string } | null = null, existing = found;
      if (adding && !existing) {
        ({ error } = await auth.updateUser({ phone: e164 }));
        // They have an account under this number: leave the new empty one and sign in to theirs.
        if (error && (error.code === "phone_exists" || /already.*registered/i.test(error.message))) {
          await auth.signOut({ scope: "local" }).catch(() => {});
          existing = true; error = null; setFound(true); setAdding(false);
        }
      }
      if (!adding || existing) ({ error } = await auth.signInWithOtp({ phone: e164, options: { channel: "sms" } }));
      if (error) { setBusy(false); setError(friendly(error.message)); phoneRef.current?.focus(); return; }
    }
    setBusy(false); setStep("code"); setCode(""); setWait(RESEND_SECONDS);
    setTimeout(() => codeRef.current?.focus(), 50);
  }

  /** Same tap as Continue: park the focus so the keyboard stays up through the send. */
  function holdKeyboard() {
    try { keepRef.current?.focus({ preventScroll: true }); } catch { /* fine */ }
  }

  /** For a code copied from the text ("Copy code" on Android, or a long-press on iPhone).
   *  Always shown: some phones' in-app web views don't offer clipboard reading, so then the tap
   *  puts the cursor in the code box (during the tap, so the keyboard opens) and says how to paste. */
  async function pasteCode() {
    codeRef.current?.focus();
    const manual = "Press and hold the code box, then tap Paste.";
    const fromApp = await nativeClipboard();
    if (fromApp === null && !navigator.clipboard?.readText) { setError(manual); return; }
    try {
      const v = (fromApp ?? await navigator.clipboard.readText()).replace(/\D/g, "").slice(0, 6);
      if (v.length === 6) { setCode(v); verify(v); }
      else setError("Copy the 6-digit code from the text first, then tap Paste code.");
    } catch { setError(manual); }
  }

  async function verify(token: string) {
    setBusy(true); setError(null);
    if (demo) { setBusy(false); setStep("name"); return; }
    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({ phone: e164, token, type: adding ? "phone_change" : "sms" });
    if (error || !data.user) { setBusy(false); setError(friendly(error?.message ?? "That code didn't work.")); setCode(""); return; }
    const { data: p } = await supabase.from("profiles").select("full_name").eq("id", data.user.id).maybeSingle();
    // Its own write: a number already on another profile skips only this. (CP-297)
    if (adding) await supabase.from("profiles").update({ phone: e164 }).eq("id", data.user.id);
    if ((p as { full_name?: string | null } | null)?.full_name?.trim()) return done();
    setBusy(false); setStep("name");
  }

  async function saveName(f = first, l = last, m = mail) {
    const address = m.trim().toLowerCase();
    if (!EMAIL_RE.test(address)) { setError("Please enter a valid email address."); return; }
    setBusy(true); setError(null);
    const full = `${f.trim()} ${l.trim()}`.trim();
    if (demo) {
      await fetch("/api/demo-login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: full, phone: e164, email: address }) });
      return done();
    }
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from("profiles").upsert({ id: user.id, full_name: full, email: address });
      // Separate write: if this number is already saved on another account (PHONE_IN_USE),
      // only the phone is skipped; the name and email above still save. (CP-297)
      // Apple/Google sign-ins reach this step with no number typed (CP-299).
      if (digits.length === 10) await supabase.from("profiles").update({ phone: e164 }).eq("id", user.id);
    }
    done();
  }

  async function emailSubmit() {
    setBusy(true); setError(null);
    const supabase = createClient();
    const address = email.trim().toLowerCase();
    if (!isNew) {
      const { error } = await supabase.auth.signInWithPassword({ email: address, password });
      if (error) { setBusy(false); setError(/invalid/i.test(error.message) ? "That email and password don't match. New here? Tap Create an account below." : error.message); return; }
      return done();
    }
    const full = `${first.trim()} ${last.trim()}`.trim();
    const { data, error } = await supabase.auth.signUp({ email: address, password, options: { data: { full_name: full } } });
    // Email already has an account: flip this screen to Log in with the email kept, so they're not stuck on "Create".
    if (error && /already/i.test(error.message)) return switchToLogIn();
    if (error) { setBusy(false); setError(error.message); return; }
    // Supabase answers a repeat signup with a user that has no identities instead of an error.
    if (data.user && (data.user.identities?.length ?? 0) === 0) return switchToLogIn();
    if (!data.session) { setBusy(false); setError("Check your email to confirm your account, then log in here."); setIsNew(false); return; }
    if (data.user) await supabase.from("profiles").upsert({ id: data.user.id, full_name: full });
    done();
  }

  /** Off "Almost done" or "Add your phone number". They're already signed in to a new, empty
   *  account, so sign out of it first; otherwise the app would open on that one next time. */
  async function leaveName(to: "phone" | "email") {
    setBusy(true); setError(null);
    if (!demo) await createClient().auth.signOut({ scope: "local" }).catch(() => {});
    sendRef.current++;
    setBusy(false); setAdding(false); setFound(false); setCode(""); setFirst(""); setLast(""); setMail("");
    if (to === "email") setIsNew(false);
    setStep(to);
    if (finish || addPhone) router.replace(`/${slug}/login?next=${encodeURIComponent(next)}`);
  }

  function openEmail() { setIsNew(false); setPassword(""); setError(null); setStep("email"); }

  /** Off the code screen, to fix the number. */
  function backToPhone() { sendRef.current++; setFound(false); setStep("phone"); setError(null); }

  function switchToLogIn() {
    setBusy(false); setIsNew(false); setPassword("");
    setError("You already have an account with this email. Enter your password to log in.");
  }

  function done() {
    try { localStorage.setItem(HAS_ACCOUNT_KEY, "1"); } catch { /* fine */ }
    markSignedIn(slug);
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="flex min-h-[100dvh] flex-col px-6" style={{ paddingTop: "calc(2rem + env(safe-area-inset-top, 0px))", paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))" }}>
      {/* Not readOnly: an iPhone closes the keyboard when focus moves to a read-only box, and the
          code box (focused after the send, outside the tap) can't reopen it, so no "From Messages". */}
      <input ref={keepRef} aria-hidden tabIndex={-1} inputMode="numeric" autoComplete="off" defaultValue=""
        className="pointer-events-none fixed left-0 top-0 h-px w-px bg-transparent text-[16px] opacity-0" />
      {step === "phone" && (
        <div className="flex flex-1 flex-col animate-rise">
          {adding && <BackButton label="Back to sign-in" disabled={busy} onClick={() => leaveName("phone")} />}
          <div className={`${adding ? "mt-[3vh]" : "mt-[5vh]"} text-center`}><Wordmark name={clinicName} logoUrl={logoUrl} size="lg" /></div>
          {!adding && <p className="mt-7 text-center text-[16px] text-faint">Welcome to {clinicName}</p>}
          <h1 className={`${adding ? "mt-7" : "mt-1.5"} text-center text-[30px] font-semibold leading-[1.15] tracking-[-0.02em]`}>{adding ? "Add your phone number" : "Sign up or log in using your phone number"}</h1>
          {adding && <p className="mt-2 text-center text-[15.5px] leading-snug text-faint">One last step for new accounts. Been here before? Use the number you joined with and we&apos;ll find your account.</p>}
          <form className="mt-7" onSubmit={(e) => { e.preventDefault(); if (digits.length === 10 && !busy) { holdKeyboard(); sendCode(); } }}>
            <label className="flex h-[62px] items-center gap-3 rounded-[18px] bg-white px-5 ring-1 ring-line focus-within:ring-2 focus-within:ring-ink/80">
              <span className="text-[22px]" aria-hidden>🇺🇸</span>
              <span className="text-[18px]">+1</span>
              <input
                ref={phoneRef} inputMode="numeric" autoComplete="tel-national" aria-label="Phone number" placeholder="Phone number"
                value={formatNational(digits)} onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").replace(/^1(?=\d{10})/, "").slice(0, 10))}
                className="h-full flex-1 bg-transparent text-[18px] outline-none placeholder:text-faint"
              />
            </label>
            {error && <p className="mt-3 text-center text-[14px] text-red-600">{error}</p>}
            <button type="submit" disabled={digits.length !== 10 || busy} className="btn-ink mt-4">{busy && !picking ? "Sending…" : "Continue"}</button>
          </form>
          <Terms />
          {!adding && <>
            <OrLine text="or log back in" />
            <SocialButtons providers={providers} busy={busy} verb="Sign in with" onPick={continueWith} top tight />
            <button type="button" disabled={busy} onClick={openEmail}
              className={`${providers.length > 0 ? "mt-3" : "mt-4"} flex h-[52px] w-full items-center justify-center rounded-[14px] text-[16px] font-semibold ring-1 ring-line transition active:scale-[0.99] disabled:opacity-60`}>
              Use email instead
            </button>
            <Link href={`/${slug}`} className="mt-auto pt-6 text-center text-[16px] underline underline-offset-4">Continue as guest</Link>
          </>}
        </div>
      )}

      {step === "email" && (
        <div className="flex flex-1 flex-col animate-rise">
          {textOn && (
            <BackButton label="Back to phone sign-in" onClick={() => { setStep("phone"); setError(null); }} />
          )}
          <div className={`${textOn ? "mt-[3vh]" : "mt-[6vh]"} text-center`}><Wordmark name={clinicName} logoUrl={logoUrl} size="lg" /></div>
          <p className="mt-7 text-center text-[16px] text-faint">Welcome to {clinicName}</p>
          <h1 className="mt-1.5 text-center text-[30px] font-semibold leading-[1.15] tracking-[-0.02em]">{isNew ? "Create your account" : textOn ? "Log in with your email" : "Sign in"}</h1>
          {/* With text sign-in on, Google/Apple are on the first screen, one Back away. */}
          {!isNew && !textOn && providers.length > 0 && <>
            <SocialButtons providers={providers} busy={busy} verb="Sign in with" onPick={continueWith} top />
            <OrLine text="or use your email" />
          </>}
          <form className={!isNew && !textOn && providers.length > 0 ? "mt-5" : "mt-7"} onSubmit={(e) => { e.preventDefault(); emailSubmit(); }}>
            {isNew && <>
              <input className="field" placeholder="First name" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} required />
              <input className="field mt-3" placeholder="Last name" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} />
            </>}
            <input className={`field ${isNew ? "mt-3" : ""}`} type="email" inputMode="email" autoCapitalize="none" placeholder="Email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <PasswordField className="mt-3" placeholder={isNew ? "Choose a password (8+ characters)" : "Password"} autoComplete={isNew ? "new-password" : "current-password"} minLength={isNew ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} required />
            {error && <p className="mt-3 text-center text-[14px] text-red-600">{error}</p>}
            <button type="submit" disabled={busy} className="btn-ink mt-4">{busy ? "One moment…" : isNew ? "Create account" : "Sign in"}</button>
          </form>
          {isNew && !textOn && <SocialButtons providers={providers} busy={busy} verb="Sign up with" onPick={continueWith} />}
          <Terms />
          <button type="button" onClick={() => { setError(null); if (textOn) setStep("phone"); else setIsNew((v) => !v); }} className="mt-5 text-center text-[15px] font-medium text-brand">{isNew ? "I already have an account" : "New here? Create an account"}</button>
          {!isNew && <a href={`https://www.atlas-engine.app/${slug}/forgot-password`} className="mt-3 text-center text-[14.5px] text-sub">Forgot your password?</a>}
          <Link href={`/${slug}`} className="mt-auto pt-8 text-center text-[16px] underline underline-offset-4">Continue as guest</Link>
        </div>
      )}

      {step === "code" && (
        <div className="flex flex-1 flex-col animate-rise">
          <BackButton label="Back to phone number" onClick={backToPhone} />
          <h1 className="mt-[11vh] text-center text-[30px] font-semibold tracking-[-0.02em]">Enter the code we texted you</h1>
          <p className="mt-2 text-center text-[15.5px] text-faint">We sent it to {e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1 ($1) $2-$3")}</p>
          {found && <p role="status" className="mt-2 text-center text-[14.5px] text-sub">That number already has an account, so this code signs you in to it.</p>}
          <form className="mt-8" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify(code); }}>
            <div className="relative rounded-[18px] bg-white py-5 ring-1 ring-line" onClick={() => codeRef.current?.focus()}>
              <div className="flex justify-center gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <span key={i} className={`grid h-9 w-8 place-items-end justify-center border-b-2 pb-1 text-[24px] tabular-nums ${i === code.length ? "border-ink" : "border-line"}`}>{code[i] ?? ""}</span>
                ))}
              </div>
              <input
                ref={codeRef} id="one-time-code" name="one-time-code" type="text" inputMode="numeric" pattern="[0-9]*"
                autoComplete="one-time-code" aria-label="Code" value={code}
                onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(v); setError(null); if (v.length === 6 && !busy) verify(v); }}
                // Not opacity-0: iPhones skip the "From Messages" code for a box they treat as hidden.
                // A clear box over the six slots looks the same and still takes the code.
                className="absolute inset-0 h-full w-full bg-transparent text-[16px] text-transparent caret-transparent outline-none selection:bg-transparent"
                style={{ WebkitTextFillColor: "transparent" }}
              />
            </div>
            {code.length < 6 && (
              <button type="button" onClick={pasteCode} disabled={busy} className="mx-auto mt-3 block text-[15px] font-medium text-brand">Paste code</button>
            )}
            {demo && <p className="mt-3 text-center text-[13px] text-faint">Demo clinic: any 6 digits work.</p>}
            {error && <p className="mt-3 text-center text-[14px] text-red-600">{error}</p>}
            <button type="submit" disabled={code.length !== 6 || busy} className="btn-ink mt-4">{busy ? "Checking…" : "Continue"}</button>
          </form>
          <Terms />
          <div className="mt-10 flex items-center justify-between">
            <button type="button" disabled={wait > 0 || busy} onClick={sendCode}
              className="h-11 rounded-full bg-tint px-5 text-[15px] font-medium text-brand disabled:opacity-60">Resend code</button>
            {wait > 0 && <Countdown left={wait} />}
          </div>
          <button type="button" onClick={backToPhone} className="mt-6 text-center text-[14.5px] text-sub">Use a different number</button>
        </div>
      )}

      {step === "name" && (
        <form className="flex flex-1 flex-col animate-rise" onSubmit={(e) => { e.preventDefault(); if (first.trim() && mail.trim()) saveName(); }}>
          <BackButton label="Back to phone number" disabled={busy} onClick={() => leaveName(textOn ? "phone" : "email")} />
          <h1 className="mt-[5vh] text-center text-[30px] font-semibold tracking-[-0.02em]">Almost done</h1>
          <p className="mt-2 text-center text-[15.5px] text-faint">So {clinicName} knows who&apos;s coming in.</p>
          {/* After the phone code only (not when Apple/Google just sent them back here). */}
          {!finish && !adding && providers.length > 0 && <>
            <SocialButtons providers={providers} busy={busy} verb="Continue with" onPick={continueWith} top />
            <OrLine text="or type it" />
          </>}
          <input className={`field ${!finish && !adding && providers.length > 0 ? "mt-5" : "mt-8"}`} placeholder="First name" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} autoFocus={!!finish || adding || providers.length === 0} />
          <input className="field mt-3" placeholder="Last name" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} />
          <input className="field mt-3" type="email" inputMode="email" placeholder="Email" autoComplete="email" value={mail} onChange={(e) => { setMail(e.target.value); setError(null); }} />
          <p className="mt-2 px-1 text-[13px] leading-snug text-faint">For your receipts, rewards and offers from {clinicName}. Unsubscribe anytime.</p>
          {error && <p className="mt-3 text-center text-[14px] text-red-600">{error}</p>}
          <button type="submit" disabled={!first.trim() || !mail.trim() || busy} className="btn-ink mt-5">{busy ? "Saving…" : "Continue"}</button>
          <button type="button" disabled={busy} onClick={() => leaveName("email")} className="mt-5 text-center text-[15px] text-sub">Already have an account? <span className="font-semibold text-brand">Log in with email</span></button>
        </form>
      )}
    </div>
  );
}

function BackButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="-ml-2 flex h-11 items-center gap-1 self-start px-2 text-[16px] font-medium text-sub">
      <span aria-hidden className="text-[22px] leading-none">‹</span> Back
    </button>
  );
}

function OrLine({ text }: { text: string }) {
  return (
    <div className="mt-5 flex items-center gap-3 text-[13px] text-faint" aria-hidden>
      <span className="h-px flex-1 bg-line" />{text}<span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** Apple / Google buttons. Apple's look follows its guidelines: black, Apple logo, same size as the
 *  others. Apple and Google each allow only "Sign up with", "Sign in with" or "Continue with" (not
 *  "Create account with"). `top`: first thing on the step, so no "or" line above. */
function SocialButtons({ providers, busy, verb, onPick, top = false, tight = false }: { providers: SocialProvider[]; busy: boolean; verb: "Sign up with" | "Sign in with" | "Continue with"; onPick: (p: SocialProvider) => void; top?: boolean; tight?: boolean }) {
  if (providers.length === 0) return null;
  return (
    <div className={tight ? "mt-4" : top ? "mt-7" : "mt-5"}>
      {!top && <div className="mb-4 flex items-center gap-3 text-[13px] text-faint" aria-hidden>
        <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
      </div>}
      <div className="space-y-3">
        {providers.map((p) => p === "apple" ? (
          <button key={p} type="button" disabled={busy} onClick={() => onPick(p)}
            className="flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-black text-[16px] font-semibold text-white transition active:scale-[0.99] disabled:opacity-60">
            <svg viewBox="0 0 17 20" className="-mt-0.5 h-[19px] w-[16px]" fill="currentColor" aria-hidden><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.8 1.3 10.3.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.2ZM11.6 3.1c.7-.9 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4Z" /></svg>
            {verb} Apple
          </button>
        ) : (
          <button key={p} type="button" disabled={busy} onClick={() => onPick(p)}
            className="flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-white text-[16px] font-semibold text-ink ring-1 ring-line transition active:scale-[0.99] disabled:opacity-60">
            <svg viewBox="0 0 48 48" className="h-[19px] w-[19px]" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44Z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5Z" /></svg>
            {verb} Google
          </button>
        ))}
      </div>
    </div>
  );
}

function Terms() {
  return (
    <p className="mt-5 text-center text-[14px] text-faint">
      I agree to <a className="text-ink" href="https://www.atlas-engine.app/legal/terms" target="_blank" rel="noopener noreferrer">Terms of Service</a> &amp; <a className="text-ink" href="https://www.atlas-engine.app/legal/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
    </p>
  );
}

function Countdown({ left }: { left: number }) {
  const r = 11, c = 2 * Math.PI * r;
  return (
    <span className="flex items-center gap-2.5 text-[16px] tabular-nums">
      <svg viewBox="0 0 28 28" className="h-7 w-7 -rotate-90" aria-hidden>
        <circle cx="14" cy="14" r={r} fill="none" stroke="#E6E8EA" strokeWidth="3" />
        <circle cx="14" cy="14" r={r} fill="none" stroke="#171B26" strokeWidth="3" strokeDasharray={c} strokeDashoffset={c * (1 - left / RESEND_SECONDS)} strokeLinecap="round" />
      </svg>
      00:{String(left).padStart(2, "0")}
    </span>
  );
}

function formatNational(d: string) {
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Linking Apple/Google to the phone account failed: they can still type their name. */
function linkFriendly(provider: SocialProvider) {
  const name = provider === "apple" ? "Apple" : "Google";
  return `Couldn't connect ${name} right now. Type your name and email below instead.`;
}

function friendly(msg: string) {
  const m = msg.toLowerCase();
  if (m.includes("expired") || m.includes("invalid")) return "That code didn't work. Check it, or tap Resend code.";
  if (m.includes("rate") || m.includes("too many")) return "Too many tries. Wait a minute and try again.";
  if (m.includes("phone") && m.includes("provider")) return "Text sign-in isn't switched on yet. Please ask the clinic.";
  return msg;
}
