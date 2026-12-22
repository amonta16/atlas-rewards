"use client";
import { useEffect, useState } from "react";
import { campaignFromLocation, rememberCampaign } from "@/lib/campaign-storage";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Mail, MailCheck, Shield, Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeRedirect } from "@/lib/utils";
import { SwitchBusinessLink } from "@/components/customer/switch-business-link";
import { SocialButtons } from "@/components/auth/social-buttons";
import type { SocialEnabled } from "@/lib/social-login";

/**
 * Customer login — CP-37.1 revision.
 *
 * Two new affordances on top of the original password-only form:
 *
 *   1. ?confirm=1 banner. The signup page now redirects here with
 *      ?confirm=1 when Supabase is configured to require email
 *      confirmation. Customers used to be silently dropped at /app
 *      with a half-built account; now they see a clear "Check your
 *      inbox" banner so they know to confirm before signing in.
 *
 *   2. "Send me a sign-in link" button. Anyone who can't remember
 *      their password — or who was created via invite / magic-link
 *      and never set one — can tap this and Supabase will email
 *      them a one-time sign-in link.  Resolves the wave of "I
 *      created an account but can't log in" reports.
 */
/**
 * CP-47: role-aware routing. A front-desk / manager / agency-admin account
 * signing in here used to land in the CUSTOMER app (the page always
 * defaulted to /app). Now we look up the user's roles and send anyone with
 * a privileged role to /<slug>/manage instead. An explicit ?next= still
 * wins (invite + /manage-guard links). Also adds a "Forgot password?" link
 * and a front-desk heading when arriving from the manage portal.
 */
async function destinationAfterAuth(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  appBase: string,
): Promise<string> {
  if (typeof window !== "undefined") {
    const next = new URLSearchParams(window.location.search).get("next");
    if (next) return safeRedirect(next, `${appBase}/app`);
  }
  // CP-179: staff who are ALSO guests (an owner with the app on his phone)
  // were trapped in the front desk — every sign-in from the guest app sent
  // privileged roles to /manage. Now the desk is reached only on purpose:
  // the /manage guard's ?next=, or ?staff=1 (desk links / bookmarks).
  // Everyone else lands in the guest app, where staff get an "Open the
  // front desk" card on the Profile tab. userId/supabase kept for callers.
  void supabase; void userId;
  const staff = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("staff") === "1";
  return `${appBase}${staff ? "/manage" : "/app"}`;
}

/* CP-103 (QA S-01): password fields hid what was typed with no way to check
   it, so a typo could only be found by failing to sign in. One small,
   accessible eye toggle, shared by both forms on this route group. */
function PasswordInput({
  value, onChange, required, minLength, autoComplete, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        type={show ? "text" : "password"}
        value={value}
        onChange={e => onChange(e.target.value)}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className="h-12 rounded-xl pr-11"
      />
      <button
        type="button"
        onClick={() => setShow(v => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="absolute inset-y-0 right-0 px-3 flex items-center text-zinc-400 hover:text-zinc-700 transition-colors"
        tabIndex={-1}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/**
 * "Sign in with Google / Apple" sits above the email form (shown only where lib/social-settings.ts
 * allows it, never in the front-desk context). Someone new who taps it gets an account and goes to
 * "Almost done" on the sign-up page for their phone + birthday; someone whose Google/Apple email
 * matches their existing account is signed in to that account, points and all (Supabase links
 * identities by verified email).
 */
export default function CustomerLogin({ social }: { social: SocialEnabled }) {
  // CP-135: remember a promo campaign (?c=) for after sign-in.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const slug = window.location.pathname.split("/").filter(Boolean)[0] ?? "";
    rememberCampaign(slug, campaignFromLocation());
  }, []);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // CP-47: front-desk context — true when bounced here from /manage.
  const [staffContext, setStaffContext] = useState(false);
  // Slug-aware base path ("" on subdomain, "/<slug>" on path access).
  const [base, setBase] = useState("");
  // CP-37.1 — confirm-email banner shown when ?confirm=1 is set.
  const [showConfirmBanner, setShowConfirmBanner] = useState(false);
  // CP-37.1 — magic-link flow state.
  const [linkSending, setLinkSending] = useState(false);
  const [linkSent, setLinkSent] = useState<string | null>(null);
  // Back from Apple/Google on the website without a session (/auth/callback ?error=social).
  const [socialFailed, setSocialFailed] = useState(false);
  // Where Apple/Google go afterwards: ?next wins, like the email sign-in.
  const [nextPath, setNextPath] = useState<string | null>(null);

  // Pre-fill email + read ?confirm=1 from the URL.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const prefill = sp.get("email");
    if (prefill) setEmail(prefill);
    if (sp.get("confirm") === "1") setShowConfirmBanner(true);
    if (sp.get("error") === "social") setSocialFailed(true);
    setNextPath(sp.get("next"));
    // Front-desk heading when arriving from the /manage guard or ?staff=1.
    const next = sp.get("next") ?? "";
    if (sp.get("staff") === "1" || /\/manage(\/|$)/.test(next)) setStaffContext(true);
    setBase(window.location.pathname.replace(/\/login\/?$/, ""));
  }, []);

  // CP-43: if a session already exists (e.g. an agency admin who just
  // clicked "Front desk" and was bounced here by the /manage guard during
  // a cookie-refresh race), forward straight to ?next instead of making
  // them re-type a password. This is what kills the "log in → customer
  // preview → click again → finally the front desk" cycle.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled || !user) return;
      // CP-45: slug-aware default — on path-based access this page lives at
      // /<slug>/login, so a bare "/app" default 404s. Strip "/login" from the
      // current path to keep the slug prefix (subdomain: "/login" → "" → "/app").
      const appBase = window.location.pathname.replace(/\/login\/?$/, "");
      // CP-47: role-aware — privileged accounts go to /manage, not /app.
      const dest = await destinationAfterAuth(supabase, user.id, appBase);
      if (cancelled) return;
      router.replace(dest);
    })();
    return () => { cancelled = true; };
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr(null);
    // CP-218: a dropped connection used to leave "Signing in…" up forever
    // (a thrown error skipped setLoading(false)). Now it says what happened.
    try {
      await signIn();
    } catch (e) {
      console.error("[login] failed", e);
      setErr(typeof navigator !== "undefined" && navigator.onLine === false
        ? "You're offline. Connect to Wi-Fi or turn off Airplane Mode, then try again."
        : "We couldn't reach the server — your connection may be weak. Please try again.");
      setLoading(false);
    }
  }

  async function signIn() {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      // CP-37.1 — surface the most common Supabase auth errors in
      // language a customer can actually act on, instead of "Invalid
      // login credentials" for every failure mode.
      const msg = (error.message || "").toLowerCase();
      if (msg.includes("email not confirmed")) {
        setErr("Your email hasn't been confirmed yet. Check your inbox for the confirmation link, or tap \"Send me a sign-in link\" below.");
      } else if (msg.includes("invalid login")) {
        setErr("Wrong email or password. If you signed up via an invite, you may not have a password yet — tap \"Send me a sign-in link\" below.");
      } else if (/fetch|network|abort|timed? ?out|load failed|retryable/i.test(`${error.message} ${error.name}`)) {
        setErr("We couldn't reach the server — your connection may be weak. Please try again.");
      } else {
        setErr(error.message);
      }
      setLoading(false);
      return;
    }
    // CP-47: role-aware landing. ?next= still wins (invite + /manage-guard
    // links); otherwise privileged accounts go to /manage, customers to /app.
    let appBase = "";
    if (typeof window !== "undefined") {
      appBase = window.location.pathname.replace(/\/login\/?$/, "");
    }
    const { data: { user } } = await supabase.auth.getUser();
    const dest = user
      ? await destinationAfterAuth(supabase, user.id, appBase)
      : `${appBase}/app`;
    router.push(dest);
    router.refresh();
  }

  // CP-37.1 — magic-link fallback. Works whether or not the user has
  // a password set, AND auto-confirms the email if Supabase Auth has
  // confirmation enabled — so this is a one-button rescue for every
  // common signup-broke-mid-way failure mode.
  async function sendMagicLink() {
    if (!email) {
      setErr("Enter your email first, then tap the sign-in link button.");
      return;
    }
    setLinkSending(true);
    setErr(null);
    const supabase = createClient();
    // CP-37.5: pass ?next through to the magic-link redirect so the
    // post-confirm landing is /<slug>/manage for managers / front-desk.
    let next: string | null = null;
    if (typeof window !== "undefined") {
      next = new URLSearchParams(window.location.search).get("next");
    }
    const dest = safeRedirect(next, "/app");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo:
          typeof window !== "undefined"
            ? `${window.location.origin}${dest}`
            : undefined,
      },
    });
    setLinkSending(false);
    if (error) {
      setErr(error.message);
      return;
    }
    setLinkSent(email);
  }

  return (
    // CP-178: the branded split-screen shell lives in ./layout.tsx.
    <main className="w-full max-w-sm">
      <div>
        {staffContext && (
          <div className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
            <Shield className="h-3 w-3" /> Front desk
          </div>
        )}
        <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">
          {staffContext ? "Front desk sign-in" : "Welcome back"}
        </h2>
        <p className="text-[15px] text-zinc-500 mt-2">
          {staffContext
            ? "Sign in to run the front desk for this business."
            : "Sign in to check your points and rewards."}
        </p>

        {showConfirmBanner && !linkSent && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex items-start gap-3">
            <MailCheck className="h-5 w-5 text-emerald-600 mt-0.5 shrink-0" />
            <div className="text-sm">
              <div className="font-semibold text-emerald-900">Almost there — check your inbox</div>
              <p className="text-xs text-emerald-700 mt-0.5 leading-snug">
                We sent you a confirmation link. Tap it to finish creating your account, then come back here to sign in.
              </p>
            </div>
          </div>
        )}

        {linkSent && (
          <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50 p-3 flex items-start gap-3">
            <MailCheck className="h-5 w-5 text-sky-600 mt-0.5 shrink-0" />
            <div className="text-sm">
              <div className="font-semibold text-sky-900">Sign-in link sent</div>
              <p className="text-xs text-sky-700 mt-0.5 leading-snug">
                Check <strong>{linkSent}</strong> — tap the link in the email to sign in. You can close this tab.
              </p>
            </div>
          </div>
        )}

        {socialFailed && !linkSent && (
          <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            That sign-in didn&apos;t finish. Please try again.
          </p>
        )}

        {!staffContext && (
          <SocialButtons
            social={social} verb="Sign in with" orText="or use your email"
            next={safeRedirect(nextPath, `${base}/app`)}
            finish={`${base}/signup?finish=1${nextPath ? `&next=${encodeURIComponent(safeRedirect(nextPath, `${base}/app`))}` : ""}`}
          />
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold text-zinc-800">Email</Label>
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="you@example.com" className="h-12 rounded-xl" />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold text-zinc-800">Password</Label>
              <Link href={`${base}/forgot-password`} className="text-xs font-semibold text-brand-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <PasswordInput value={password} onChange={setPassword} required autoComplete="current-password" />
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Button type="submit" className="h-12 w-full rounded-xl text-[15px] font-semibold shadow-lg shadow-brand-primary/25" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</Button>
        </form>

        {/* CP-49: front-desk staff don't use email/password — send them to
            the branded PIN keypad. This ONLY shows in the staff context
            (arriving from the /manage guard) so the customer-facing login
            stays a pure customer portal with no front-desk overlay. */}
        {staffContext && (
          <div className="mt-4 pt-4 border-t">
            <Link
              href={`${base}/frontdesk`}
              className="w-full inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-lg border border-zinc-200 py-2.5 text-zinc-700 hover:bg-zinc-50"
            >
              <Shield className="h-4 w-4" />
              Front desk? Enter with your PIN →
            </Link>
          </div>
        )}

        {/* CP-37.1: one-tap rescue. */}
        <div className="mt-4 pt-4 border-t">
          <button
            type="button"
            onClick={sendMagicLink}
            disabled={linkSending || !email}
            className="w-full inline-flex items-center justify-center gap-2 text-sm font-semibold text-zinc-700 hover:text-zinc-900 disabled:opacity-50"
          >
            <Mail className="h-4 w-4" />
            {linkSending ? "Sending…" : "Send me a sign-in link instead"}
          </button>
          <p className="text-[11px] text-zinc-500 text-center mt-1.5 leading-snug">
            Forgot your password, or signed up via invite? Tap above — we'll email you a one-time sign-in link.
          </p>
        </div>

        <p className="text-xs text-center text-muted-foreground mt-4">
          {/* CP-98: was href="/signup" — an absolute path that loses the
              business slug on path-based access (native app + www), landing
              on a 404. `base` keeps the slug ("" on subdomains, where
              middleware routes /signup correctly). */}
          New here? <Link href={`${base}/signup`} className="font-semibold text-brand-primary">Create an account</Link>
        </p>

        {/* CP-98: escape hatch back to the business finder. */}
        <div className="mt-3 text-center">
          <SwitchBusinessLink label="Wrong business? Find yours" />
        </div>
      </div>
    </main>
  );
}
