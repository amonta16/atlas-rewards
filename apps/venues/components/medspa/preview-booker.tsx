"use client";
/**
 * components/medspa/preview-booker.tsx — /medspa/book/<slug>, booking for a preview owner.
 *
 * CP-284: a quiz, one question per screen. The easy taps come first and the contact details last, and
 * the calendar opens on the same page:
 *   1 · role at the practice (tap, moves on by itself)
 *   2 · where the practice is today (tap, moves on)        → book_answered
 *   3 · name (+ email only if the preview has none)         → book_named
 *   4 · mobile + the two optional SMS boxes → POST /api/landing/lead with preview_slug
 *       (practice, email and zip are filled on the server from the preview; qualifies as before;
 *        links the lead to the preview so booking ends the follow-up and claims the launch bonus)
 *   5 · the calendar (TimePicker)
 * Above every step: the 3 launch bonuses as small prize icons, so they always see what's waiting.
 * The page is still (no video background); on a computer, a still phone of their own app sits beside it.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Clapperboard, Gift, Loader2, Lock, Mail, Receipt, RectangleVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import { LAUNCH_BONUS, LAUNCH_CALL, ROLES, STAGES } from "@/lib/landing/medspa-funnel";
import { CALL_MINUTES } from "@/lib/landing/availability";
import { SMS_INFO_CONSENT_TEXT, SMS_MARKETING_CONSENT_TEXT, SMS_PRIVACY_URL, SMS_TERMS_URL } from "@/lib/preview/consent";
import { track } from "@/lib/landing/analytics";
import { TimePicker } from "./medspa-funnel";

type Lead = { id: string; first: string; qualified: boolean; booked: boolean } | null;
type Phase = "quiz" | "time" | "booked" | "notfit";
type Step = 0 | 1 | 2 | 3;
const STEPS = 4;

const FIELD = "s-focus h-[52px] w-full scroll-mb-28 rounded-xl border border-[var(--s-line)] bg-white px-4 text-[16px] text-[var(--s-ink)] placeholder:text-[var(--s-ink-3)]/70 focus:border-[var(--s-ocean)]/60";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// On a phone the button stays in reach above the bottom edge while the long consent text scrolls under it.
const STICKY = "max-sm:sticky max-sm:bottom-[max(12px,env(safe-area-inset-bottom))] max-sm:z-10 max-sm:shadow-[0_10px_30px_-6px_rgba(2,20,70,.45)]";
const PRIZE_ICON = { film: Clapperboard, banner: RectangleVertical, receipt: Receipt } as const;

function metaIds() {
  const c = (k: string) => document.cookie.split("; ").find((x) => x.startsWith(`${k}=`))?.split("=")[1] ?? "";
  let fbc = c("_fbc");
  const fbclid = new URLSearchParams(window.location.search).get("fbclid");
  if (!fbc && fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
  return { fbp: c("_fbp"), fbc };
}

/** Funnel step counts (Admin → Funnels). Same origin, fire and forget. */
function step(slug: string, event: "book_answered" | "book_named") {
  fetch("/api/preview/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, event }), keepalive: true }).catch(() => null);
}

// CP-282: with a 30-day window the weekday alone is ambiguous, so the date is in it ("Monday, Dec 14").
const fmtWhen = (iso: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" }).format(new Date(iso));

export function PreviewBooker({ slug, business, hasEmail, hasPhone = false, lead, bonusDeadline, src, aside }: {
  slug: string; business: string; hasEmail: boolean; /** CP-317: the funnel already has their mobile: no phone step. */ hasPhone?: boolean; lead: Lead; bonusDeadline: string | null; src: string;
  /** Shown beside the quiz on a computer (a still phone of their app); gone once the calendar opens. */
  aside?: React.ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>(lead?.booked ? "booked" : lead?.qualified ? "time" : "quiz");
  const [at, setAt] = useState<Step>(0);
  const [leadId, setLeadId] = useState<string | null>(lead?.qualified ? lead.id : null);
  const [first, setFirst] = useState(lead?.first ?? "");
  const [role, setRole] = useState<string | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [info, setInfo] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notFit, setNotFit] = useState<"area_taken" | "not_a_fit">("not_a_fit");
  const [bonusEnds, setBonusEnds] = useState<string | null>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const source = `preview_book:${src}`;

  // The bonus deadline in the visitor's own time zone (client only, so server and browser agree).
  useEffect(() => { if (bonusDeadline && Date.parse(bonusDeadline) > Date.now()) setBonusEnds(fmtWhen(bonusDeadline)); }, [bonusDeadline]);
  // Each new step or phase: focus its question (screen readers hear it). Not on first load.
  // On a phone they may have scrolled down to tap the last answer: bring the card's top back into view.
  useEffect(() => {
    if (started.current) {
      headRef.current?.focus({ preventScroll: true });
      const top = cardRef.current?.getBoundingClientRect().top;
      if (top != null && top < 8) {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: Math.max(0, window.scrollY + top - 12), behavior: still ? "auto" : "smooth" });
      }
    }
    started.current = true;
  }, [phase, at]);

  const steps = hasPhone ? STEPS - 1 : STEPS;
  const go = (n: Step) => { setErr(null); setAt(n); track("quiz_step", { source, step: n + 1 }); };

  function pickRole(id: string) {
    setRole(id);
    window.setTimeout(() => go(1), 160);
  }
  function pickStage(id: string) {
    setStage(id);
    step(slug, "book_answered");
    window.setTimeout(() => go(2), 160);
  }
  function submitName(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Please add your name.");
    if (!hasEmail && !EMAIL_RE.test(email.trim())) return setErr("Please enter a valid email, so we can send the invite.");
    step(slug, "book_named");
    if (hasPhone) { void send(); return; } // CP-317: email + mobile came from the funnel: straight to the calendar
    go(3);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const hp = (new FormData(e.currentTarget).get("website_url_hp") as string | null) || undefined;
    if (phone.replace(/\D/g, "").length < 10) return setErr("Please enter a mobile number with area code.");
    await send(hp);
  }

  async function send(hp?: string) {
    if (!role || !stage) { go(role ? 1 : 0); return setErr("Tap an answer to keep going."); }
    setBusy(true); setErr(null);
    track("lead_submitted", { source });
    try {
      const p = new URLSearchParams(window.location.search);
      const r = await fetch("/api/landing/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(), ...(hasPhone ? {} : { phone: phone.trim() }), ...(hasEmail ? {} : { email: email.trim() }), role, stage, practice_type: "Med spa",
          preview_slug: slug, source, path: window.location.pathname, website_url_hp: hp,
          utm_source: p.get("utm_source") ?? "", utm_campaign: p.get("utm_campaign") ?? "", utm_content: p.get("utm_content") ?? "", ...metaIds(),
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { qualified?: boolean; lead_id?: string; event_id?: string; reason?: string; error?: string };
      if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
      if (!hasPhone && (info || marketing) && j.qualified !== undefined) {
        // Optional texts. A failure here never blocks booking.
        await fetch("/api/preview/sms-optin", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, phone: phone.trim(), sms_consent: info, sms_marketing_consent: marketing }) }).catch(() => null);
      }
      setFirst(name.trim().split(/\s+/)[0] ?? "");
      if (j.qualified && j.lead_id) {
        track("lead_qualified", { source, event_id: j.event_id });
        setLeadId(j.lead_id); setPhase("time");
      } else {
        track("lead_unqualified", { source });
        setNotFit(j.reason === "area_taken" ? "area_taken" : "not_a_fit"); setPhase("notfit");
      }
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Something went wrong.");
    } finally { setBusy(false); }
  }

  // The bonus row is drawn from the server's answer (no jump when the page wakes up); only the date waits for the browser.
  const bonusOn = !!bonusDeadline;
  const callTitle = `${business}'s ${LAUNCH_CALL.name}`;
  const bonusTotal = `$${LAUNCH_BONUS.total.toLocaleString("en-US")}`;
  const firstName = name.trim().split(/\s+/)[0] ?? "";
  const Q = "text-[clamp(1.3rem,1.1rem+1vw,1.75rem)] font-bold leading-[1.15] tracking-[-0.025em] outline-none";

  const side = phase === "quiz" && aside;
  return (
    <div className={cn(side && "mx-auto lg:grid lg:max-w-[960px] lg:grid-cols-[minmax(0,540px)_320px] lg:items-center lg:justify-center lg:gap-16")}>
    <div className={cn("mx-auto w-full", phase === "time" ? "max-w-[1060px]" : "max-w-[540px]")}>
      {(phase === "quiz" || phase === "time") && (
        <div className="mb-3 text-center sm:mb-5">
          {phase === "quiz" && (
            <div className={cn(at > 0 && "hidden sm:block")}>
              <p className="s-load-1 text-[12px] sm:text-[12.5px] font-bold uppercase tracking-[0.12em] text-white/80">{CALL_MINUTES} min · video · with Andrew</p>
              <h1 className="s-load-1 mx-auto mt-1.5 max-w-[20ch] text-[clamp(1.55rem,1.1rem+2vw,2.4rem)] sm:mt-2 font-bold leading-[1.06] tracking-[-0.035em] text-white">
                {bonusOn ? <>Book your call. Lock in {bonusTotal} in bonuses.</> : <>Book {callTitle}.</>}
              </h1>
            </div>
          )}
          {bonusOn && <Prizes ends={bonusEnds} />}
        </div>
      )}

      <div ref={cardRef} className={cn("s-load-2 scroll-mt-3 rounded-[24px] bg-white sm:rounded-[28px] text-[var(--s-ink)] shadow-[0_40px_90px_-40px_rgba(2,20,70,.7)] ring-1 ring-white/60", phase === "time" ? "p-3 sm:p-5" : "p-4 pb-5 sm:p-7")}>
        {phase === "quiz" && (
          <>
            <div className="mb-4 flex items-center gap-3 sm:mb-5">
              {at > 0
                ? <button type="button" onClick={() => go((at - 1) as Step)} className="s-focus -my-1 -ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--s-ink-2)] hover:bg-[var(--s-paper)]" aria-label="Back"><ArrowLeft className="h-[18px] w-[18px]" aria-hidden /></button>
                : null}
              <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={steps} aria-valuenow={at + 1} aria-label={`Step ${at + 1} of ${steps}`}>
                {Array.from({ length: steps }, (_, i) => (
                  <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i <= at ? "bg-[var(--s-ocean)]" : "bg-[var(--s-line)]")} />
                ))}
              </div>
              <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-[var(--s-ink-3)]">{at + 1} of {steps}</span>
            </div>

            <div key={at} className="animate-[s-up_.28s_cubic-bezier(.2,.8,.2,1)_both] motion-reduce:animate-none">
              {at === 0 && (
                <div role="group" aria-labelledby="q-role">
                  <h2 id="q-role" ref={headRef} tabIndex={-1} className={Q}>What&apos;s your role at {business}?</h2>
                  <Options items={ROLES} value={role} onPick={pickRole} label="q-role" />
                </div>
              )}

              {at === 1 && (
                <div role="group" aria-labelledby="q-stage">
                  <h2 id="q-stage" ref={headRef} tabIndex={-1} className={Q}>Where is {business} today?</h2>
                  <Options items={STAGES} value={stage} onPick={pickStage} label="q-stage" />
                </div>
              )}

              {at === 2 && (
                <form onSubmit={submitName} noValidate aria-labelledby="q-name">
                  <h2 id="q-name" ref={headRef} tabIndex={-1} className={Q}>Who should Andrew expect on the call?</h2>
                  <div className="mt-4 grid gap-3 sm:mt-5">
                    <label className="grid gap-1.5"><span className="text-[13.5px] font-semibold">Your name</span>
                      <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoCapitalize="words" autoCorrect="off" spellCheck={false}
                        enterKeyHint={hasEmail ? "go" : "next"} className={FIELD} placeholder="Maria Lopez"
                        onKeyDown={(e) => { if (e.key === "Enter" && !hasEmail && !email.trim()) { e.preventDefault(); emailRef.current?.focus(); } }} /></label>
                    {!hasEmail && <label className="grid gap-1.5"><span className="text-[13.5px] font-semibold">Email (for the invite)</span>
                      <input ref={emailRef} value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" className={FIELD} placeholder="you@practice.com" /></label>}
                  </div>
                  {err && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{err}</p>}
                  <button type="submit" disabled={busy} className={cn("s-btn s-btn-primary s-focus mt-5 w-full disabled:opacity-60", STICKY)}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}{hasPhone ? "See open times" : "Next"} <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </form>
              )}

              {at === 3 && (
                <form onSubmit={submit} noValidate aria-labelledby="q-phone">
                  <h2 id="q-phone" ref={headRef} tabIndex={-1} className={Q}>Last one{firstName ? `, ${firstName}` : ""}. Where should we text your confirmation?</h2>
                  <label className="mt-4 grid gap-1.5 sm:mt-5"><span className="text-[13.5px] font-semibold">Mobile</span>
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="go" className={FIELD} placeholder="(805) 555-0123" /></label>

                  <fieldset className="mt-4 space-y-2.5 rounded-2xl bg-[var(--s-paper)] p-3.5 text-[12.5px] leading-snug text-[var(--s-ink-3)] ring-1 ring-[var(--s-line)]">
                    <legend className="sr-only">Text messages (optional)</legend>
                    <label className="flex cursor-pointer gap-3"><input type="checkbox" checked={info} onChange={(e) => setInfo(e.target.checked)} className="mt-px h-5 w-5 shrink-0 accent-[#0B5FD6]" /><span>{SMS_INFO_CONSENT_TEXT}</span></label>
                    <label className="flex cursor-pointer gap-3"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-px h-5 w-5 shrink-0 accent-[#0B5FD6]" /><span>{SMS_MARKETING_CONSENT_TEXT}</span></label>
                    <p>Both optional. <a className="underline" href={SMS_TERMS_URL}>Terms</a> · <a className="underline" href={SMS_PRIVACY_URL}>Privacy</a></p>
                  </fieldset>
                  <input name="website_url_hp" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

                  {err && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{err}</p>}
                  <button type="submit" disabled={busy} className={cn("s-btn s-btn-primary s-focus mt-4 w-full disabled:opacity-60", STICKY)}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}See open times <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                  <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[12px] text-[var(--s-ink-3)]"><Lock className="h-3.5 w-3.5" aria-hidden />Only used to set up your call.</p>
                </form>
              )}
            </div>
          </>
        )}

        {phase === "time" && leadId && (
          <TimePicker leadId={leadId} firstName={first} practice={business} source={source} headRef={headRef}
            extraNotes={`From the app preview (${slug}). Their app is already built.`}
            call={{ title: callTitle, about: `${first ? `${first}, ` : ""}you leave with these, whether or not you sign up:`, perks: LAUNCH_CALL.takeaways.map((t) => t.t) }} />
        )}

        {phase === "booked" && (
          <div className="py-4 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><CalendarDays className="h-6 w-6" aria-hidden /></span>
            <h2 ref={headRef} tabIndex={-1} className="mt-4 text-[1.6rem] font-bold leading-tight tracking-[-0.025em] outline-none">You&apos;re already booked{first ? `, ${first}` : ""}.</h2>
            <p className="mx-auto mt-3 max-w-[34rem] text-[15px] leading-relaxed text-[var(--s-ink-2)]">Your call details and the confirm link are in your email. Need a different time? Reply to that email and Andrew will move it.</p>
          </div>
        )}

        {phase === "notfit" && (
          <div className="py-4 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--s-ice)] text-[var(--s-ocean)]"><Mail className="h-6 w-6" aria-hidden /></span>
            <h2 ref={headRef} tabIndex={-1} className="mt-4 text-[1.6rem] font-bold leading-tight tracking-[-0.025em] outline-none">
              {notFit === "area_taken" ? `You're on the waitlist${first ? `, ${first}` : ""}.` : `Thanks${first ? `, ${first}` : ""}. We've emailed you.`}
            </h2>
            <p className="mx-auto mt-3 max-w-[34rem] text-[15px] leading-relaxed text-[var(--s-ink-2)]">
              {notFit === "area_taken"
                ? "A practice near you holds this area right now. If it opens up, you'll hear from Andrew first."
                : "Launch Plan calls are for owners and managers of practices that are open today. If that's you after all, reply to the email and Andrew will set up a time."}
            </p>
          </div>
        )}
      </div>

      {phase === "quiz" && (
        <ul className="mx-auto mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] font-semibold text-white/90">
          {["No card", "Month to month if you go live", "Your app is already built"].map((t) => <li key={t} className="flex items-center gap-1.5"><Check className="h-4 w-4" strokeWidth={3} aria-hidden />{t}</li>)}
        </ul>
      )}
    </div>
    {side && <div className="hidden lg:block">{aside}</div>}
    </div>
  );
}

/** The 3 launch bonuses as small prizes: always in view, so they know what's waiting once they book. */
function Prizes({ ends }: { ends: string | null }) {
  return (
    <div className="s-load-2 mx-auto mt-3 max-w-[540px] sm:mt-3.5">
      <ul className="grid grid-cols-3 gap-2" aria-label="Your launch bonuses">
        {LAUNCH_BONUS.items.map((b) => {
          const Icon = PRIZE_ICON[b.icon];
          return (
            <li key={b.id} className="flex flex-col items-center gap-1 rounded-2xl bg-white/[.12] px-1 pb-1.5 pt-2 text-white ring-1 ring-white/25 sm:px-1.5 sm:pb-2 sm:pt-2.5">
              <span className="relative grid h-8 w-8 place-items-center rounded-xl sm:h-9 sm:w-9 bg-[#FFF6DD] text-[#7A5400] shadow-[0_6px_14px_-8px_rgba(0,0,0,.6)]">
                <Icon className="h-[18px] w-[18px]" aria-hidden />
                <Gift className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full bg-[#F5B400] p-[2px] text-white" aria-hidden />
              </span>
              <span className="text-[11.5px] font-semibold leading-tight sm:text-[12px]">{b.short}</span>
              <span className="text-[11px] font-medium leading-none text-white/75">${b.value.toLocaleString("en-US")} value</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 min-h-[1.2em] text-[12px] font-semibold text-[#FFE7A6] sm:mt-2 sm:text-[12.5px]">Waiting for you when you book{ends ? ` before ${ends}` : ""}</p>
    </div>
  );
}

/** One answer per row, big tap targets. Tapping picks it and moves on. */
function Options({ items, value, onPick, label }: { items: ReadonlyArray<{ id: string; label: string }>; value: string | null; onPick: (id: string) => void; label: string }) {
  return (
    <div className="mt-4 grid gap-2 sm:mt-5 sm:gap-2.5" role="radiogroup" aria-labelledby={label}>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button key={it.id} type="button" role="radio" aria-checked={on} onClick={() => onPick(it.id)}
            className={cn("s-focus flex min-h-[50px] w-full touch-manipulation items-center justify-between gap-3 rounded-2xl border px-4 py-2 text-left text-[15.5px] font-semibold leading-snug transition-[color,background-color,border-color,transform] duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[.985] sm:min-h-[54px]",
              on ? "border-[var(--s-ocean)] bg-[var(--s-ice)] text-[var(--s-ink)]" : "border-[var(--s-line)] bg-white text-[var(--s-ink-2)] hover:border-[var(--s-ocean)]/50 hover:bg-[var(--s-paper)]")}>
            {it.label}
            <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", on ? "border-[var(--s-ocean)] bg-[var(--s-ocean)] text-white" : "border-[var(--s-line)]")}>
              {on && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
