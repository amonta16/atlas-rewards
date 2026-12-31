"use client";
/**
 * PreviewStart — CP-232/233/234 · /medspa/app, step by step:
 *
 *   search your spa (the build starts right away)
 *   → a short reveal while the brand goes live (SCAN_MS)
 *   → straight into med.atlas-engine.app/p/<slug> (no extra tap)
 *
 * Lead-magnet audit, step 3: nothing is asked before the app is on screen. The lead is
 * captured on the app page itself (email + zip, on scroll-past or 45 s: PreviewGate in
 * apps/medspa, POST /api/preview/unlock). The contact, code and quiz steps below are no
 * longer reached from the search; they stay for the portal (step 4) to reuse.
 *
 * Search and the build go through our server only (keys stay private). Every
 * request failure ends on a clear message with a way forward, never a blank page.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Loader2, MapPin, RotateCcw, Search, WifiOff } from "lucide-react";
import { SalesArc } from "@/components/landing/sales-arc"; // CP-265
import { ReviewStrip } from "@/components/landing/review-strip"; // CP-239
import { TeamProof } from "@/components/landing/team-proof"; // CP-251
import { ResultsShowcase } from "@/components/landing/results-showcase"; // CP-268
import { StickyBuildBar } from "./sticky-build-bar"; // CP-254
import { Showcase } from "@/components/site/showcase"; // CP-258
import { OwnerVideos } from "@/components/landing/owner-videos"; // CP-258
import { AsSeenAtStamp } from "@/components/landing/as-seen-at"; // CP-277
import { DemoVideo } from "@/components/landing/demo-video"; // CP-338
import { track } from "@/lib/landing/analytics";
import { BOOKING_TOOLS, CHALLENGES, MIN_OFFERED, OFFER_GROUPS, PICK, PRIORITIES } from "@/lib/preview/quiz";
import { TrioVideo } from "@/components/landing/trio-video";
import { OceanBackground } from "@/components/site/ocean-background"; // CP-307
import { AppPhoneStill, type AppPhoneStillProps } from "@/components/medspa/app-phone-still"; // CP-317
import { SMS_CONSENT_PAGE, SMS_INFO_CONSENT_TEXT, SMS_MARKETING_CONSENT_TEXT, SMS_PRIVACY_URL, SMS_TERMS_URL } from "@/lib/preview/consent";

type Suggestion = { placeId: string; main: string; secondary: string };
type Step = "search" | "contact" | "code" | "booking" | "offer" | "challenges" | "priorities" | "finishing" | "claim" | "ready" | "error";

const POLL_MS = 2500;
/**
 * The scan screen's minimum run. Was 22 s (CP-235); the lead-magnet audit cut it to a short
 * reveal: the app opens the moment its brand is live (build phase 1), never padded.
 */
const SCAN_MS = 3_500;

/** What the build found on their site (from /api/preview/status once ready). */
type Found = { site: string | null; logo: string | null; color: string | null; treatments: number; treatmentNames: string[]; photos: number; team: number; font: string | null; still?: AppPhoneStillProps };
const GIVE_UP_MS = 220_000;
/** CP-315: after the brand is live, how long to wait for photos + treatments before opening the app anyway. */
const ENRICH_WAIT_MS = 30_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function newSession(): string {
  try { return crypto.randomUUID().replace(/-/g, ""); } catch { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`; }
}
function cookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}
/** UTMs and click ids from the ad URL. They go to our server in POST bodies only. */
function attribution(): Record<string, string> {
  const sp = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"]) {
    const v = sp.get(k);
    if (v) out[k] = v.slice(0, 300);
  }
  const fbp = cookie("_fbp");
  const fbc = cookie("_fbc") ?? (out.fbclid ? `fb.1.${Date.now()}.${out.fbclid}` : null);
  if (fbp) out.fbp = fbp;
  if (fbc) out.fbc = fbc;
  return out;
}
/** CP-280: the placeId of a spa entered by hand (name + website) instead of picked from Google. */
const MANUAL = "manual";
const digits = (s: string) => s.replace(/\D/g, "");
const prettyPhone = (s: string) => { const d = digits(s).slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : s; };
const offline = () => typeof navigator !== "undefined" && !navigator.onLine;

const field = "h-[52px] w-full rounded-2xl border border-[#0B1B2B]/12 bg-white px-4 text-[16px] text-[#0B1B2B] placeholder:text-[#8A97A8] focus:border-[#0B5FD6] focus:outline-none focus:ring-4 focus:ring-[#0B5FD6]/15";
const primaryBtn = "s-btn s-btn-primary s-focus h-14 w-full text-[17px] disabled:cursor-not-allowed disabled:opacity-45";

/** Which of the 3 progress segments a step belongs to, and how far into it. */
const PROGRESS: Record<Step, [number, number]> = {
  search: [0, 0.2], contact: [0, 0.6], code: [0, 0.9], booking: [1, 0.3], offer: [1, 0.75],
  challenges: [2, 0.35], priorities: [2, 0.75], finishing: [2, 0.95], claim: [2, 0.98], ready: [2, 1], error: [0, 0],
};

/** CP-246: a real count of med spas that built their app this week (GET /api/preview/stats). Hidden under 3 or on any failure. */
function BuiltThisWeek({ light = false }: { light?: boolean } = {}) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    fetch("/api/preview/stats").then((r) => (r.ok ? r.json() : null)).then((j: { built_7d?: unknown } | null) => {
      if (!off && typeof j?.built_7d === "number" && j.built_7d >= 3) setN(j.built_7d);
    }).catch(() => {});
    return () => { off = true; };
  }, []);
  if (n === null) return null;
  return (
    <p className={`mt-3 flex items-center gap-2 text-[14px] font-semibold ${light ? "text-white" : "text-[#0B1B2B]"}`}>
      <span className="relative flex h-2.5 w-2.5" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" /></span>
      {n} med spas built their app this week
    </p>
  );
}

function Progress({ step, light = false }: { step: Step; light?: boolean }) {
  const [seg, frac] = PROGRESS[step];
  return (
    <div className="mt-5 grid grid-cols-3 gap-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className={`h-1.5 overflow-hidden rounded-full ${light ? "bg-white/20" : "bg-[#0B1B2B]/8"}`}>
          <div className={`h-full rounded-full transition-[width] duration-500 ${light ? "bg-white" : "bg-gradient-to-r from-[#39A0FF] via-[#0B5FD6] to-[#06318F]"}`}
            style={{ width: `${i < seg ? 100 : i === seg ? Math.round(frac * 100) : 0}%` }} />
        </div>
      ))}
    </div>
  );
}

/** CP-318: tiny cycling status words under the build bar, like Claude's "thinking" line. */
const BUILD_WORDS = ["Scanning", "Parsing", "Extracting", "Vectorizing", "Meshing", "Tokenizing", "Compiling", "Stitching", "Rendering", "Calibrating", "Assembling", "Polishing"];
function BuildTicker() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % BUILD_WORDS.length), 1300);
    return () => clearInterval(t);
  }, []);
  return (
    <p aria-hidden className="mt-2 h-4 text-[12px] font-medium tracking-[0.02em]">
      <span key={i} className="pv-tick inline-block">{BUILD_WORDS[i]}&hellip;</span>
    </p>
  );
}

function StepShell({ step, title, sub, onBack, children, footer }: {
  step: Step; title: string; sub?: React.ReactNode; onBack?: () => void; children: React.ReactNode; footer?: React.ReactNode;
}) {
  // CP-280: the same look as the search page (white logo, content on a white card). CP-307: dark fluted glass + grain.
  return (
    <div className="site s-ocean relative min-h-[100dvh] overflow-x-clip">
      <OceanBackground eager style={{ position: "fixed" }} />
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col px-5 pb-8 pt-6">
        <header className="flex h-10 items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/atlas-engine-logo-navy.png" alt="Atlas Engine" width={1315} height={494} className="h-6 w-auto brightness-0 invert" />
          {onBack && (
            <button type="button" onClick={onBack} className="s-focus inline-flex items-center gap-1 rounded-full px-2 py-1 text-[14px] text-white/85 hover:bg-white/10">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back
            </button>
          )}
        </header>
        <h1 className="mt-8 text-[30px] font-bold leading-[1.1] tracking-[-0.025em] text-white">{title}</h1>
        <Progress step={step} light />
        <div className="mt-5 flex flex-1 flex-col rounded-[26px] bg-white p-5 text-[#0B1B2B] shadow-[0_40px_90px_-40px_rgba(2,20,70,.7)] sm:p-6">
          {sub && <div className="mb-4 text-[16px] text-[#3A4A5C]">{sub}</div>}
          <div className="flex-1">{children}</div>
          {footer && <div className="sticky bottom-0 -mx-5 mt-6 rounded-b-[26px] bg-gradient-to-t from-white via-white to-white/0 px-5 pb-1 pt-4 sm:-mx-6 sm:px-6">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

export function PreviewStart() {
  // CP-315: "Take your app on the go" is gone (the app opens a few seconds later anyway).
  const [sad, setSad] = useState(false);
  const [qualified, setQualified] = useState<boolean | null>(null);
  const [step, setStep] = useState<Step>("search");
  const [error, setError] = useState<{ message: string; offline?: boolean; retry?: Suggestion } | null>(null);
  // search
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  // CP-280: the backup when search fails or the spa isn't on Google
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSite, setManualSite] = useState("");
  const [manualErr, setManualErr] = useState<string | null>(null);
  // the build
  const [spa, setSpa] = useState<Suggestion | null>(null);
  const [preview, setPreview] = useState<{ slug: string; url: string } | null>(null);
  const [built, setBuilt] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [unlocked, setUnlocked] = useState(false); // CP-317: they already gave email + mobile for this spa
  // contact + code
  const [contact, setContact] = useState({ first: "", last: "", email: "", phone: "", consent: false, marketing: false });
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  // quiz
  const [tool, setTool] = useState<string | null>(null);
  const [toolOther, setToolOther] = useState("");
  const [offered, setOffered] = useState<string[]>([]);
  const [openGroup, setOpenGroup] = useState<string | null>(OFFER_GROUPS[0].id);
  const [challenges, setChallenges] = useState<string[]>([]);
  const [priorities, setPriorities] = useState<string[]>([]);
  // request state for the current step
  const [busy, setBusy] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [pct, setPct] = useState(0);

  const session = useRef("");
  const abort = useRef<AbortController | null>(null);
  const attr = useRef<Record<string, string>>({});
  const hp = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => { session.current = newSession(); attr.current = attribution(); }, []);

  // CP-237: "Don't leave me!" while the app finishes: when they switch away and come back,
  // or (desktop) move the mouse up to the tab bar.
  useEffect(() => {
    if (step !== "finishing") return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const sadFor = () => { setSad(true); clearTimeout(t); t = setTimeout(() => setSad(false), 3500); };
    const onVis = () => { if (document.visibilityState === "visible") sadFor(); };
    const onLeave = (e: MouseEvent) => { if (e.clientY <= 0) sadFor(); };
    document.addEventListener("visibilitychange", onVis);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", onVis); document.documentElement.removeEventListener("mouseleave", onLeave); };
  }, [step]);
  useEffect(() => { setStepError(null); window.scrollTo({ top: 0 }); }, [step]);

  // Debounced autocomplete
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); setSearchError(null); return; }
    const t = setTimeout(async () => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      setSearching(true);
      try {
        const r = await fetch("/api/preview/places/autocomplete", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: ac.signal,
          body: JSON.stringify({ input: q, session: session.current }),
        });
        const j = (await r.json().catch(() => ({}))) as { suggestions?: Suggestion[]; error?: string };
        if (!r.ok) { setSearchError(j.error ?? "Search is having trouble."); setManualOpen(true); setSuggestions([]); track("preview_search_failed", { status: r.status }); return; }
        setSearchError(null);
        setSuggestions(j.suggestions ?? []);
        setActive(-1);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setSearchError(offline() ? "You seem to be offline. Check your connection." : "Search is having trouble.");
        if (!offline()) setManualOpen(true);
      } finally {
        if (!ac.signal.aborted) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  // Poll the build in the background while they answer.
  useEffect(() => {
    if (!preview || built) return;
    let stop = false;
    const started = Date.now();
    let misses = 0;
    let first = true;
    let readyAt: number | null = null;
    (async () => {
      while (!stop) {
        // First check right away: a preview that's already built (same spa searched before) answers at once.
        if (!first) await new Promise((r) => setTimeout(r, POLL_MS));
        first = false;
        if (stop) return;
        try {
          const r = await fetch(`/api/preview/status?slug=${encodeURIComponent(preview.slug)}`, { cache: "no-store" });
          const j = (await r.json().catch(() => ({}))) as { status?: string; found?: Found | null; enriching?: boolean; unlocked?: boolean };
          if (r.ok && (j.status === "ready" || j.status === "expired")) {
            setFound(j.found ?? null);
            setEnriching(!!j.enriching);
            setUnlocked(!!j.unlocked);
            // CP-315: wait for their photos and treatments too (phase 2, ~8 s, 22 s at worst), so the
            // phone never opens on the example menu and then swaps. Capped so nobody waits forever.
            readyAt ??= Date.now();
            if (!j.enriching || j.status === "expired" || Date.now() - readyAt > ENRICH_WAIT_MS) { setBuilt(true); return; }
            misses = 0;
            continue;
          }
          misses = r.ok ? 0 : misses + 1;
        } catch { misses++; }
        if (misses > 8 || Date.now() - started > GIVE_UP_MS) { setBuilt(true); return; } // the page shows whatever is there
      }
    })();
    return () => { stop = true; };
  }, [preview, built]);

  // The scan: progress climbs steadily for at least SCAN_MS (and waits at 96% if the build isn't
  // done yet), findings tick in as it goes, then the reveal.
  useEffect(() => {
    if (step !== "finishing") return;
    const t0 = Date.now();
    const t = setInterval(() => {
      const target = Math.min(96, Math.round(((Date.now() - t0) / SCAN_MS) * 96));
      setPct((p) => Math.max(p, target));
    }, 200);
    return () => clearInterval(t);
  }, [step]);
  useEffect(() => {
    if (step !== "finishing" || !built || pct < 96) return;
    setPct(100);
    const t = setTimeout(() => {
      track("preview_ready", { contact: unlocked });
      // CP-317: "Done! Where should we send it?" (email + mobile) before their app opens. Skipped when
      // they already gave it for this spa, or when the build didn't finish (nothing to send).
      if (preview && found && !unlocked) { setStep("claim"); return; }
      setStep("ready");
      // Straight into their app: the "ready" screen below only shows while the page loads.
      if (preview) window.location.assign(preview.url);
    }, 900);
    return () => clearTimeout(t);
  }, [step, built, pct, preview, found, unlocked]);

  const start = useCallback(async (s: Suggestion) => {
    setSuggestions([]);
    setSpa(s);
    setPreview(null);
    setBuilt(false);
    setFound(null);
    setError(null);
    setPct(0);
    setStep("finishing"); // audit step 3: no form before the app
    track("preview_search", { selected: true, manual: s.placeId === MANUAL });
    try {
      const r = await fetch("/api/preview/start", {
        method: "POST", headers: { "Content-Type": "application/json" },
        // CP-280: placeId "manual" = the backup form (name + website), no Google lookup.
        body: JSON.stringify(s.placeId === MANUAL
          ? { manual: { name: s.main, website: s.secondary }, session: session.current, hp: hp.current?.value || undefined, ...attr.current }
          : { place_id: s.placeId, session: session.current, hp: hp.current?.value || undefined, ...attr.current }),
      });
      const j = (await r.json().catch(() => ({}))) as { slug?: string; status?: string; url?: string; error?: string; area_open?: boolean | null };
      if (!r.ok || !j.slug || !j.url) {
        track("preview_failed", { reason: String(r.status) });
        setError({ message: r.status === 429 ? "You've built a few previews already. Please wait a few minutes and try again." : j.error ?? "Something went wrong on our side. Please try again.", retry: s });
        setStep("error");
        return;
      }
      setPreview({ slug: j.slug, url: j.url });
      setQualified(typeof j.area_open === "boolean" ? j.area_open : null);
      session.current = newSession();
      track("preview_started", {});
    } catch {
      setError({ message: offline() ? "You seem to be offline. Check your connection and try again." : "We couldn't reach our server. Please try again.", offline: offline(), retry: s });
      setStep("error");
    }
  }, []);

  async function post(url: string, body: Record<string, unknown>): Promise<{ ok: boolean; json: Record<string, unknown> }> {
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return { ok: r.ok, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    } catch {
      return { ok: false, json: { error: offline() ? "You seem to be offline. Check your connection." : "We couldn't reach our server. Please try again." } };
    }
  }

  // CP-317: the lead. Email + mobile (+ the two optional SMS boxes) → /api/preview/unlock, then their app.
  async function submitClaim(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !preview) return;
    const d = digits(contact.phone);
    if (!EMAIL_RE.test(contact.email.trim())) return setStepError("Please enter a valid email.");
    if (!(d.length === 10 || (d.length === 11 && d.startsWith("1")))) return setStepError("Please enter a US mobile number.");
    setBusy(true); setStepError(null);
    const r = await post("/api/preview/unlock", {
      slug: preview.slug, email: contact.email.trim(), phone: contact.phone, sms_consent: contact.consent, sms_marketing_consent: false, // CP-318: one box here
      hp: hp.current?.value || undefined,
    });
    if (!r.ok && r.json.error !== "This preview has expired. Please build a new one.") { setBusy(false); return setStepError(String(r.json.error ?? "Something went wrong. Please try again.")); }
    if (r.json.event_id) track("preview_contact", { event_id: String(r.json.event_id) });
    setStep("ready");
    window.location.assign(preview.url);
  }

  async function submitContact(e: React.FormEvent) {
    e.preventDefault();
    const d = digits(contact.phone);
    if (!contact.first.trim()) return setStepError("Please enter your first name.");
    if (!EMAIL_RE.test(contact.email.trim())) return setStepError("Please enter a valid email.");
    if (!(d.length === 10 || (d.length === 11 && d.startsWith("1")))) return setStepError("Please enter a US mobile number.");
    if (!preview) return setStepError("One moment, we're still starting your app…");
    setBusy(true);
    const { ok, json } = await post("/api/preview/contact", {
      slug: preview.slug, first_name: contact.first.trim(), last_name: contact.last.trim(), email: contact.email.trim(), phone: contact.phone,
      sms_consent: contact.consent, sms_marketing_consent: contact.marketing, hp: hp.current?.value || undefined,
    });
    setBusy(false);
    if (!ok) return setStepError(String(json.error ?? "That didn't go through. Please try again."));
    if (json.event_id) track("preview_contact", { event_id: String(json.event_id) });
    // The texted code is an SMS too: only for owners who ticked the informational box.
    if (json.verify && contact.consent) {
      setNeedsCode(true);
      const sent = await post("/api/preview/verify", { slug: preview.slug, action: "send" });
      if (sent.ok && !sent.json.skip) { setStep("code"); return; }
    }
    setStep("booking");
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) return;
    if (digits(code).length < 4) return setStepError("Enter the code we texted you.");
    setBusy(true);
    const { ok, json } = await post("/api/preview/verify", { slug: preview.slug, action: "check", code: digits(code) });
    setBusy(false);
    if (!ok) return setStepError(String(json.error ?? "That code didn't match. Try again."));
    setStep("booking");
  }

  async function resendCode() {
    if (!preview) return;
    setBusy(true);
    const { ok, json } = await post("/api/preview/verify", { slug: preview.slug, action: "send" });
    setBusy(false);
    setStepError(ok ? "New code sent." : String(json.error ?? "Couldn't send a new code."));
  }

  async function submitAnswers() {
    if (!preview) return;
    setBusy(true);
    const { ok, json } = await post("/api/preview/answers", {
      slug: preview.slug, booking_system: toolOther.trim() || tool, offered, challenges, priorities,
    });
    setBusy(false);
    if (!ok) return setStepError(String(json.error ?? "We couldn't save that. Please try again."));
    track("preview_quiz_done", { priorities: priorities.join(",") });
    setQualified(typeof json.qualified === "boolean" ? json.qualified : null);
    setPct(0);
    setStep("finishing");
  }

  /** CP-280: build from name + website (no Google search). */
  function submitManual() {
    const name = query.trim();
    const site = manualSite.trim();
    if (name.length < 2) { setManualErr("Type your spa's name in the box above first."); document.getElementById("pv-search")?.focus(); return; }
    if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(site)) { setManualErr("Enter your website, like yourspa.com."); document.getElementById("pv-site")?.focus(); return; }
    setManualErr(null);
    start({ placeId: MANUAL, main: name, secondary: site });
  }

  const toggle = (list: string[], set: (v: string[]) => void, id: string, max?: number) => {
    if (list.includes(id)) set(list.filter((x) => x !== id));
    else if (!max || list.length < max) set([...list, id]);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const s = suggestions[active >= 0 ? active : 0]; if (s) start(s); }
    else if (e.key === "Escape") setSuggestions([]);
  };

  // CP-237: never "built" here. Even when the server build is already done (a spa searched before),
  // "complete" belongs to the end of the scan animation on the finishing step, not to this step.
  const buildChip = useMemo(() => spa && (
    <div className="inline-flex items-center gap-2 rounded-full bg-[#E6F1FF] px-3 py-1.5 text-[13px] font-semibold text-[#0B5FD6]">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      {`Building ${spa.main}'s app…`}
    </div>
  ), [spa]);

  const honeypot = <input ref={hp} type="text" name="website_url_hp" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />;

  /** CP-258: "Build my app" further down the page: back to the search box, cursor in it. */
  const toSearch = () => {
    track("hero_cta_clicked", { source: "medspa_app:showcase" });
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("pv-search-box")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    window.setTimeout(() => (document.getElementById("pv-search") as HTMLInputElement | null)?.focus({ preventScroll: true }), reduce ? 0 : 450);
  };

  /* ───────────── search (landing) ───────────── */
  if (step === "search") {
    return (
      <div className="site min-h-[100dvh] overflow-x-clip bg-[var(--s-soft)]">
        {honeypot}
        {/* CP-257: the hero in brand blue (inverted from CP-252/256's white). Ocean gradient, a faint white grid,
            white gulls and type, "patient app" in light chrome, and the white search box popping off the blue with
            a white light travelling round it. The 3 phones sit in the white section below (their video is white +
            multiply, which only blends on white). CP-307: the hero is now the dark fluted glass + grain like the
            rest of the site (Andrew, 2026-12-17); the grid and the light blobs are gone. */}
        <div className="s-ocean relative overflow-hidden">
          <OceanBackground eager />
          {/* CP-265: the half-circle and payment notifications (was the paper birds) */}
          <SalesArc />
          <header className="s-wrap relative z-10 flex h-[72px] items-center justify-between">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/atlas-engine-logo-navy.png" alt="Atlas Engine" width={1315} height={494} className="h-7 w-auto brightness-0 invert" />
            <a href="/med-spas" className="text-[14px] font-semibold text-white/85 hover:text-white">How it works</a>
          </header>
          <main className="s-wrap relative pb-32 pt-3 text-center sm:pb-40 sm:pt-6">
            {/* CP-308: direct, starts with the verb (CP-309: the subhead is one short line; the checklist under the box carries Free / no card / a minute); the power words in Instrument Serif italic with the chrome sweep.
                The pill ("Free · For med spas") is gone: the checklist below already says Free. */}
            <h1 className="s-rise mx-auto mt-6 max-w-[14ch] text-[clamp(2.4rem,1.5rem+3.4vw,4.3rem)] font-bold leading-[1.02] tracking-[-0.035em] text-white lg:max-w-[18ch]" style={{ ["--d" as string]: ".08s" }}>
              Build your med spa&apos;s 24/7{" "}
              <span className="s-chrome-light whitespace-nowrap font-[family-name:var(--font-site-display)] text-[1.16em] font-normal italic leading-[0.9] tracking-[-0.01em]">sales machine</span>.
            </h1>
            <p className="s-rise mx-auto mt-5 max-w-[32rem] text-[18px] leading-snug text-white/80" style={{ ["--d" as string]: ".16s" }}>
              Build your own patient app.
            </p>

            <div className="s-rise relative mx-auto mt-7 w-full max-w-[560px] text-left" style={{ ["--d" as string]: ".24s" }}>
              <label htmlFor="pv-search" className="sr-only">Your med spa&apos;s name</label>
              {/* CP-253: says "click here". A blue border with a light that travels around it (site.css .s-glowfield)
                  and a soft pulse, plus a Build button inside: it starts the top suggestion, or puts the cursor in the box. */}
              <div id="pv-search-box" className="s-glowfield s-glowfield-light rounded-[18px] p-[2px]">
                <div className="relative z-[1] flex h-[62px] items-center gap-3 rounded-2xl bg-white pl-5 pr-2">
                  <Search className="h-5 w-5 shrink-0 text-[#0B5FD6]" aria-hidden />
                  <input
                    id="pv-search" type="text" role="combobox" aria-expanded={suggestions.length > 0} aria-controls={listId} aria-autocomplete="list"
                    aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined} autoComplete="off" autoFocus enterKeyHint="search"
                    placeholder="Your med spa's name" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey}
                    className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-[#0B1B2B] placeholder:text-[#5B6878] focus:outline-none"
                  />
                  {searching && <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#0B5FD6]" aria-label="Searching" />}
                  <button type="button"
                    onClick={() => { const s = suggestions[active >= 0 ? active : 0]; if (s) start(s); else if (manualOpen) submitManual(); else document.getElementById("pv-search")?.focus(); }}
                    className="s-btn s-btn-primary s-focus !h-[46px] shrink-0 !px-4 !text-[15px]">
                    <span className="hidden sm:inline">Build my app</span><span className="sm:hidden">Build</span><ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </div>
              {suggestions.length > 0 && (
                <ul id={listId} role="listbox" className="absolute inset-x-0 top-[72px] z-20 overflow-hidden rounded-2xl border border-[#0B1B2B]/10 bg-white py-1.5 shadow-[0_24px_50px_-24px_rgba(11,27,43,.45)]">
                  {suggestions.map((s, i) => (
                    <li key={s.placeId} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                      <button type="button" onMouseEnter={() => setActive(i)} onClick={() => start(s)} className={`flex w-full items-start gap-3 px-4 py-2.5 text-left ${i === active ? "bg-[#F1F6FD]" : ""}`}>
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0B5FD6]" aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate text-[15.5px] font-semibold text-[#0B1B2B]">{s.main}</span>
                          <span className="block truncate text-[13.5px] text-[#5B6878]">{s.secondary}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                  <li className="px-4 pb-1 pt-1.5 text-right text-[11px] text-[#8A97A8]">Search by Google</li>
                </ul>
              )}
              {/* CP-280: never a dead end. When Google search fails (or they can't find their spa), build from their website instead. */}
              {manualOpen ? (
                <form onSubmit={(e) => { e.preventDefault(); submitManual(); }} className="mt-3 rounded-2xl bg-white p-3 text-left shadow-[0_24px_50px_-24px_rgba(2,20,70,.6)] sm:p-4">
                  <p className="text-[14.5px] font-semibold text-[#0B1B2B]">
                    {searchError ? "Search is slow right now. Use your website instead:" : "Build it from your website instead:"}
                  </p>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <label className="sr-only" htmlFor="pv-site">Your website</label>
                    <input id="pv-site" type="text" inputMode="url" autoComplete="url" placeholder="yourspa.com" value={manualSite} onChange={(e) => setManualSite(e.target.value)}
                      className="h-12 min-w-0 flex-1 rounded-xl border border-[#0B1B2B]/12 px-3.5 text-[16px] text-[#0B1B2B] placeholder:text-[#8A97A8] focus:border-[#0B5FD6] focus:outline-none focus:ring-4 focus:ring-[#0B5FD6]/15" />
                    <button type="submit" className="s-btn s-btn-primary s-focus !h-12 shrink-0 !px-4 !text-[15px]">Build my app<ArrowRight className="h-4 w-4" aria-hidden /></button>
                  </div>
                  <p className="mt-2 text-[12.5px] text-[#5B6878]">We use the spa name you typed above{query.trim() ? <> (<b className="text-[#0B1B2B]">{query.trim()}</b>)</> : null}.</p>
                  {manualErr && <p role="alert" className="mt-2 text-[13.5px] font-medium text-red-700">{manualErr}</p>}
                </form>
              ) : (
                <p className="mt-3 text-center">
                  <button type="button" onClick={() => { setManualOpen(true); window.setTimeout(() => document.getElementById("pv-site")?.focus(), 50); }} className="s-focus rounded text-[13.5px] font-semibold text-white/85 underline-offset-2 hover:text-white hover:underline">
                    Can&apos;t find your spa? Use your website
                  </button>
                </p>
              )}
            </div>
            <ul className="s-rise mt-5 flex flex-nowrap justify-center gap-x-3 whitespace-nowrap text-[12.5px] text-white/90 sm:flex-wrap sm:gap-x-6 sm:gap-y-2 sm:text-[14.5px]" style={{ ["--d" as string]: ".32s" }}>
              {/* CP-246: one timing claim across the page (the title says "about a minute" too). */}
              {["Free", "No card needed", "Ready in about a minute"].map((t) => (
                <li key={t} className="flex items-center gap-1 sm:gap-2"><Check className="h-3 w-3 shrink-0 text-[#BFE0FF] sm:h-4 sm:w-4" aria-hidden />{t}</li>
              ))}
            </ul>
            <div className="flex justify-center"><BuiltThisWeek light /></div>
            {/* CP-253: no price on this page (no setup fee any more); the Launch Plan call covers it. */}
          </main>
        </div>

        {/* CP-259: the 3 phones in a card lifted over the bottom of the hero, so they're in view without scrolling.
            CP-306/308: the phones sit on the fluted swirl (the hero above is the plain glass).
            CP-309: a thin dark glass frame instead of the white card, so the brightest thing on the page isn't a frame. */}
        <section className="relative flow-root bg-[var(--s-soft)]">
          <div className="s-wrap pb-6 text-center">
            <figure className="s-rise relative z-[1] mx-auto -mt-24 w-full max-w-[920px] rounded-[28px] bg-[#060A14] p-2 pb-3 shadow-[0_40px_90px_-40px_rgba(2,8,30,.75)] ring-1 ring-white/12 sm:-mt-32" style={{ ["--d" as string]: ".36s" }}>
              {/* CP-265: no guarantee here, the page's only job is the search box; it's on the preview page. */}
              {/* CP-312: loop A, a real med spa's website scanned and built into its real Atlas app (no sale pop-ups over it). */}
              <TrioVideo clip="scan" className="rounded-[20px]" />
              <figcaption className="mt-2.5 text-[13px] text-white/60">A real med spa&apos;s website, built into their own app.</figcaption>
            </figure>
          </div>
        </section>
        {/* CP-251: the team, then real client reviews, near the bottom (reviews render only once there are some). */}
        {/* CP-268: client results (Admin → Reviews & Results; hidden when there are none, CP-338) */}
        <ResultsShowcase />
        {/* CP-277: a small "As seen at" stamp, then "Why we built Atlas" */}
        {/* CP-310: down the page the bands alternate, dark grain then soft white: hero, phones + results,
            the team (dark), how it works, reviews (dark), then the demo film (soft white). */}
        <div className="relative overflow-hidden">
          <OceanBackground />
          <div className="relative"><AsSeenAtStamp dark /><TeamProof dark /></div>
        </div>
        {/* CP-258: the /med-spas product showcase (tabs + changing phone), so owners see how it works in detail */}
        <Showcase embedded onStart={toSearch} />
        <ReviewStrip dark />
        {/* CP-258: owner videos (hidden until the first real ones, CP-338) */}
        <OwnerVideos />
        {/* CP-338: the full demo film (was the "What the judges said" placeholder) */}
        <DemoVideo />
        {/* CP-259: the fine print, at the very bottom instead of under the phones (room for the sticky bar below it) */}
        <footer className="border-t border-[#0B1B2B]/8 bg-white pb-28 pt-8">
          <p className="s-wrap mx-auto max-w-[40rem] text-center text-[12.5px] leading-relaxed text-[#5B6878]">
            No form first: your app opens as soon as it&apos;s built. Text messages only if you ask for one
            (&ldquo;Text me my app&rdquo; on your preview), and you can reply STOP any time.{" "}
            <a href={SMS_CONSENT_PAGE} className="underline">SMS consent</a> · <a href={SMS_TERMS_URL} className="underline">Terms</a> · <a href={SMS_PRIVACY_URL} className="underline">Privacy Policy</a>
          </p>
        </footer>
        {/* CP-254: the CTA that follows you down the page once the search box is out of view */}
        <StickyBuildBar targetId="pv-search-box" inputId="pv-search" />
      </div>
    );
  }

  /* ───────────── error ───────────── */
  if (step === "error" && error) {
    return (
      <StepShell step="error" title="That didn't work">
        {error.offline && <WifiOff className="h-6 w-6 text-[#0B5FD6]" aria-hidden />}
        <p role="alert" className="text-[16px] text-[#3A4A5C]">{error.message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {error.retry && <button type="button" onClick={() => start(error.retry!)} className="s-btn s-btn-primary s-focus"><RotateCcw className="h-4 w-4" aria-hidden /> Try again</button>}
          <button type="button" onClick={() => { setStep("search"); setQuery(""); }} className="s-btn s-btn-quiet s-focus">Search again</button>
        </div>
      </StepShell>
    );
  }

  const errLine = stepError && <p role="alert" className="mb-3 text-center text-[14px] font-medium text-red-700">{stepError}</p>;

  /* ───────────── contact ───────────── */
  if (step === "contact") {
    return (
      <StepShell step="contact" title="Where should we send your app?" sub={buildChip} onBack={() => setStep("search")}
        footer={<>{errLine}<button form="pv-contact" type="submit" disabled={busy} className={primaryBtn}>{busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}Create my app</button></>}>
        {honeypot}
        <form id="pv-contact" onSubmit={submitContact} noValidate className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-[14px] font-medium text-[#3A4A5C]">First name
              <input className={`${field} mt-1.5`} autoComplete="given-name" value={contact.first} onChange={(e) => setContact((c) => ({ ...c, first: e.target.value }))} autoFocus />
            </label>
            <label className="block text-[14px] font-medium text-[#3A4A5C]">Last name
              <input className={`${field} mt-1.5`} autoComplete="family-name" value={contact.last} onChange={(e) => setContact((c) => ({ ...c, last: e.target.value }))} />
            </label>
          </div>
          <label className="block text-[14px] font-medium text-[#3A4A5C]">Email
            <input className={`${field} mt-1.5`} type="email" inputMode="email" autoComplete="email" placeholder="you@yourspa.com" value={contact.email} onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))} />
          </label>
          {/* CP-236: the mobile number and both SMS boxes are one fieldset, so the boxes visibly (and for
              screen readers / carrier review) refer to this number. */}
          <fieldset className="space-y-3 rounded-2xl border border-[#0B1B2B]/10 p-4">
            <legend className="px-1 text-[14px] font-semibold text-[#0B1B2B]">Mobile number and text messages</legend>
            <label htmlFor="pv-mobile" className="block text-[14px] font-medium text-[#3A4A5C]">Mobile number</label>
            <div className="flex gap-2">
              <span className="grid h-[52px] shrink-0 place-items-center rounded-2xl border border-[#0B1B2B]/12 bg-[#F6F9FD] px-4 text-[16px] text-[#0B1B2B]">US +1</span>
              <input id="pv-mobile" name="mobile_phone" className={field} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(555) 555-0123" aria-describedby="pv-sms-note" value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} />
            </div>
            <p id="pv-sms-note" className="text-[12.5px] text-[#5B6878]">We only text this number if you tick a box below. Both are optional.</p>
            <label className="flex items-start gap-3 text-[12.5px] leading-snug text-[#3A4A5C]">
              <input type="checkbox" name="sms_consent" aria-describedby="pv-sms-note" className="mt-0.5 h-4 w-4 shrink-0 accent-[#0B5FD6]" checked={contact.consent} onChange={(e) => setContact((c) => ({ ...c, consent: e.target.checked }))} />
              <span>{SMS_INFO_CONSENT_TEXT}</span>
            </label>
            <label className="flex items-start gap-3 text-[12.5px] leading-snug text-[#3A4A5C]">
              <input type="checkbox" name="sms_marketing_consent" aria-describedby="pv-sms-note" className="mt-0.5 h-4 w-4 shrink-0 accent-[#0B5FD6]" checked={contact.marketing} onChange={(e) => setContact((c) => ({ ...c, marketing: e.target.checked }))} />
              <span>{SMS_MARKETING_CONSENT_TEXT}</span>
            </label>
            <p className="pl-7 text-[12.5px] text-[#5B6878]"><a href={SMS_TERMS_URL} target="_blank" className="underline">Terms</a> · <a href={SMS_PRIVACY_URL} target="_blank" className="underline">Privacy Policy</a></p>
          </fieldset>
        </form>
      </StepShell>
    );
  }

  /* ───────────── texted code ───────────── */
  if (step === "code") {
    return (
      <StepShell step="code" title="Enter the code" sub={<>We texted a 6-digit code to <b className="text-[#0B1B2B]">{prettyPhone(contact.phone)}</b>.</>}
        footer={<>{errLine}<button form="pv-code" type="submit" disabled={busy} className={primaryBtn}>{busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}Verify</button></>}>
        <form id="pv-code" onSubmit={submitCode}>
          <input className={`${field} text-center text-[24px] tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={8} autoFocus value={code} onChange={(e) => setCode(digits(e.target.value))} aria-label="6-digit code" />
        </form>
        <div className="mt-4 flex justify-between text-[14px] text-[#3A4A5C]">
          <button type="button" onClick={() => setStep("contact")} className="underline-offset-4 hover:underline">Change number</button>
          <button type="button" onClick={resendCode} disabled={busy} className="underline-offset-4 hover:underline">Resend code</button>
        </div>
      </StepShell>
    );
  }

  /* ───────────── booking software ───────────── */
  if (step === "booking") {
    const choose = (t: string | null) => { setTool(t); setToolOther(""); };
    return (
      <StepShell step="booking" title="Which booking software do you use?" sub="So your app's “Book” button goes to the right place." onBack={() => setStep(needsCode ? "code" : "contact")}
        footer={<>
          <button type="button" disabled={!tool && !toolOther.trim()} onClick={() => setStep("offer")} className={primaryBtn}>Continue</button>
          <button type="button" onClick={() => { choose("None"); setStep("offer"); }} className="mt-3 w-full text-center text-[14px] text-[#3A4A5C] underline-offset-4 hover:underline">I don&apos;t use booking software</button>
        </>}>
        <div className="grid grid-cols-3 gap-2">
          {BOOKING_TOOLS.map((t) => {
            const on = tool === t.name;
            return (
              <button key={t.name} type="button" onClick={() => choose(t.name)} aria-pressed={on}
                className={`flex h-[84px] flex-col items-center justify-center gap-1.5 rounded-xl border px-1 transition ${on ? "border-[#0B5FD6] bg-[#F1F6FD] ring-2 ring-[#0B5FD6]" : "border-[#0B1B2B]/10 bg-white hover:border-[#0B1B2B]/25"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/booking-logos/${t.logo}.png`} alt="" width={30} height={30} className="h-[30px] w-[30px] rounded-lg object-contain" />
                <span className={`line-clamp-2 max-w-full text-center text-[12px] font-semibold leading-tight ${on ? "text-[#06318F]" : "text-[#0B1B2B]"}`}>{t.name}</span>
              </button>
            );
          })}
        </div>
        <label className="mt-5 block text-[14px] font-medium text-[#3A4A5C]">Not listed? Type it
          <input className={`${field} mt-1.5`} value={toolOther} onChange={(e) => { setToolOther(e.target.value); if (e.target.value) setTool(null); }} placeholder="e.g. Jane, Acuity" />
        </label>
      </StepShell>
    );
  }

  /* ───────────── what do you offer ───────────── */
  if (step === "offer") {
    const n = offered.length;
    return (
      <StepShell step="offer" title="What do you offer?" onBack={() => setStep("booking")}
        sub={`Pick at least ${MIN_OFFERED} treatments your clinic offers.`}
        footer={<button type="button" disabled={n < MIN_OFFERED} onClick={() => setStep("challenges")} className={primaryBtn}>{n < MIN_OFFERED ? `Pick at least ${MIN_OFFERED} (${n}/${MIN_OFFERED})` : `Continue (${n} selected)`}</button>}>
        <div className="space-y-2.5">
          {OFFER_GROUPS.map((g) => {
            const open = openGroup === g.id;
            const count = g.items.filter((i) => offered.includes(i.id)).length;
            return (
              <div key={g.id} className="overflow-hidden rounded-2xl border border-[#0B1B2B]/10 bg-white">
                <button type="button" onClick={() => setOpenGroup(open ? null : g.id)} aria-expanded={open} className="flex h-[60px] w-full items-center justify-between px-5 text-left">
                  <span className="text-[17px] font-semibold text-[#0B1B2B]">{g.label}{count > 0 && <span className="ml-2 rounded-full bg-[#E6F1FF] px-2 py-0.5 text-[12px] font-bold text-[#0B5FD6]">{count}</span>}</span>
                  <ChevronDown className={`h-5 w-5 text-[#5B6878] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {open && (
                  <div className="border-t border-[#0B1B2B]/8 px-3 py-2">
                    {g.items.map((i) => {
                      const on = offered.includes(i.id);
                      return (
                        <label key={i.id} className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-3 hover:bg-[#F6F9FD]">
                          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#0B5FD6]" checked={on} onChange={() => toggle(offered, setOffered, i.id)} />
                          <span>
                            <span className="block text-[16px] text-[#0B1B2B]">{i.label}</span>
                            {i.hint && <span className="block text-[13.5px] text-[#5B6878]">{i.hint}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </StepShell>
    );
  }

  /* ───────────── pick-2 questions ───────────── */
  const PickTwo = ({ s, title, options, value, set, next, back, cta }: {
    s: Step; title: string; options: ReadonlyArray<{ id: string; label: string }>; value: string[]; set: (v: string[]) => void; next: () => void; back: () => void; cta: string;
  }) => (
    <StepShell step={s} title={title} onBack={back} sub={<>Pick exactly {PICK}. <b className="text-[#0B1B2B]">{value.length}/{PICK} selected</b></>}
      footer={<>{errLine}<button type="button" disabled={value.length !== PICK || busy} onClick={next} className={primaryBtn}>{busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}{value.length === PICK ? cta : `Pick ${PICK}`}</button></>}>
      <div className="space-y-2.5">
        {options.map((o) => {
          const on = value.includes(o.id);
          const dim = !on && value.length >= PICK;
          return (
            <button key={o.id} type="button" onClick={() => toggle(value, set, o.id, PICK)} aria-pressed={on}
              className={`w-full rounded-2xl border px-5 py-4 text-left text-[16.5px] leading-snug transition ${on ? "border-[#0B5FD6] bg-[#E6F1FF] font-semibold text-[#06318F] ring-2 ring-[#0B5FD6]" : dim ? "border-[#0B1B2B]/8 text-[#0B1B2B]/40" : "border-[#0B1B2B]/10 text-[#0B1B2B] hover:border-[#0B1B2B]/25"}`}>
              {o.label}
            </button>
          );
        })}
      </div>
    </StepShell>
  );

  if (step === "challenges") {
    return PickTwo({ s: "challenges", title: "What's holding your clinic back?", options: CHALLENGES, value: challenges, set: setChallenges, next: () => setStep("priorities"), back: () => setStep("offer"), cta: "Continue" });
  }
  if (step === "priorities") {
    return PickTwo({ s: "priorities", title: "What are your top 2 priorities?", options: PRIORITIES, value: priorities, set: setPriorities, next: submitAnswers, back: () => setStep("challenges"), cta: "Finish my app" });
  }

  /* ───────────── finishing → ready ───────────── */
  if (step === "finishing") {
    // CP-237: Dermis-style hand-off after the last question. A few seconds of "Optimizing… N%",
    // then "{First}, we're almost done…" with the progress bar, time left, OR, and "Take your app
    // on the go" (a text to our number with their app code filled in; /api/preview/sms-inbound
    // replies with the link). Leaving the page (switching apps, mouse to the tab bar) gets
    // "Don't leave me!". "Ready" still waits for the scan (SCAN_MS) and the real build status.
    const f = found;
    const brand = f?.color ?? "#0B5FD6";
    const items: Array<{ at: number; doing: string; done: string }> = [
      { at: 4, doing: f?.site ? `Reading ${f.site}` : "Reading your website", done: f?.site ? `Read ${f.site}` : "Read your website" },
      { at: 20, doing: "Finding your logo", done: f?.logo ? "Found your logo" : "Made your monogram" },
      { at: 36, doing: "Matching your brand color", done: "Matched your brand color" },
      { at: 52, doing: "Pulling your treatments", done: f?.treatments ? `Added ${f.treatments} of your treatments` : enriching ? "Your treatments are on their way" : "Added a starter menu" },
      { at: 68, doing: "Adding your photos", done: f?.photos ? `Added ${f.photos} of your photos` : "Added photos" },
      { at: 82, doing: "Setting up rewards and memberships", done: "Rewards and memberships ready" },
    ];
    const isDone = (i: number) => pct >= items[i].at + 12 && (built || i === 0);
    const stage = Math.max(0, items.findIndex((_, i) => !isDone(i)));
    const showLogo = isDone(1), showColor = isDone(2), showMenu = isDone(3);
    const name = spa?.main ?? ""; // their spa, not a first name (no form before the app since step 3)
    const optimizing = pct < 14;
    const secsLeft = Math.max(1, Math.ceil((SCAN_MS * (96 - Math.min(pct, 96))) / 96 / 1000));
    const phone = (
      <div className="relative">
        {sad && (
          <div className="absolute -left-[118px] top-2 z-10 rounded-2xl bg-white px-3.5 py-2 text-[14px] font-semibold text-[#0B1B2B] shadow-[0_12px_30px_-12px_rgba(11,27,43,.45)] ring-1 ring-black/5" role="status">
            Don&apos;t leave me!
            <span aria-hidden className="absolute -right-1.5 top-4 h-3 w-3 rotate-45 bg-white" />
          </div>
        )}
        <div className={`relative h-[220px] w-[110px] overflow-hidden rounded-[24px] border-[5px] border-[#0B1B2B] bg-white shadow-[0_30px_60px_-20px_rgba(2,20,70,.8)] transition-transform duration-500 ${sad ? "-rotate-6" : ""}`}>
          <div className="mx-auto mt-1 h-2.5 w-9 rounded-full bg-[#0B1B2B]" />
          <div className="flex h-6 items-center px-2">
            {showLogo && f?.logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={f.logo} alt="" className="h-4 max-w-[64px] object-contain" />
              : <span className="h-2 w-10 rounded-full bg-[#E6EBF2]" style={{ animation: "pvpulse 1.4s ease-in-out infinite" }} />}
          </div>
          <div className="mx-1.5 h-[62px] rounded-lg transition-colors duration-700" style={{ background: showColor ? `linear-gradient(140deg, ${brand}, ${brand}cc)` : "#E6EBF2" }} />
          <div className="mx-1.5 mt-1.5 grid grid-cols-2 gap-1">
            {[0, 1, 2, 3].map((k) => <div key={k} className="h-[38px] rounded-md transition-colors duration-700" style={{ background: showMenu ? `${brand}${k % 2 ? "26" : "40"}` : "#EEF2F7" }} />)}
          </div>
          {sad && <div className="absolute inset-0 grid place-items-center bg-white/70 text-[34px]" aria-hidden>🥺</div>}
          {pct < 100 && <div className="pointer-events-none absolute inset-x-0 top-0 h-12" style={{ animation: "pvscan 2.2s ease-in-out infinite alternate", background: `linear-gradient(180deg, transparent, ${brand}33 60%, ${brand}aa 96%, transparent)` }} />}
        </div>
      </div>
    );
    return (
      <div className="site s-ocean relative min-h-[100dvh] overflow-x-clip">
        <div aria-hidden className="s-gridbg-dark" />
        <style>{`@keyframes pvscan{0%{transform:translateY(-10%)}100%{transform:translateY(520%)}}@keyframes pvpulse{0%,100%{opacity:.55}50%{opacity:1}}@keyframes pvtick{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@keyframes pvshine{to{background-position:-200% 0}}.pv-tick{background:linear-gradient(90deg,rgba(255,255,255,.42) 0%,rgba(255,255,255,.42) 35%,#fff 50%,rgba(255,255,255,.42) 65%,rgba(255,255,255,.42) 100%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:pvtick .35s ease-out,pvshine 1.8s linear infinite}@media (prefers-reduced-motion:reduce){.pv-tick{animation:none}}`}</style>
        <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col items-center justify-center px-5 py-10 text-center" role="status" aria-live="polite">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/atlas-engine-logo-navy.png" alt="Atlas Engine" width={1315} height={494} className="absolute left-5 top-6 h-6 w-auto brightness-0 invert" />
          {optimizing ? (
            <>
              {phone}
              <p className="mt-6 text-[17px] text-white/80">Optimizing&hellip; <span className="tabular-nums">{pct}%</span></p>
              <BuildTicker />
            </>
          ) : (
            <>
              <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.025em] text-white">
                {pct >= 100 ? (name ? `${name}, it's ready!` : "It's ready!") : name ? `Building ${name}'s app…` : "We're almost done…"}
              </h1>
              <div className="mt-8">{phone}</div>
              <div className="mt-8 w-full">
                <div className="h-2.5 overflow-hidden rounded-full bg-white/20">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#BFE0FF] to-white transition-[width] duration-200" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-3 text-[15px] text-white/85">
                  {pct >= 100 ? "Done" : pct >= 96 ? "Finishing touches…" : `Est. time remaining: ${secsLeft} sec`}
                </p>
                <p className="mt-1 min-h-[20px] truncate text-[13.5px] text-white/65">{pct < 96 ? `${isDone(stage) ? items[stage].done : items[stage].doing}…` : ""}</p>
                {pct < 100 && <BuildTicker />}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
  /* ───────────── claim (CP-317, tightened CP-318) ───────────── */
  // The whole ask fits on one phone screen with "See my app" in view, no scrolling: a short title
  // (the spa's name goes in the line under it, so long names don't wrap to 3 lines), a small peek
  // of their own app, two fields, ONE short optional text box (informational only; the marketing
  // box isn't asked here), then the button.
  if (step === "claim" && preview) {
    const still = found?.still;
    const name = spa?.main ?? "Your spa";
    const small = "block text-[12.5px] font-semibold text-[#0B1B2B]";
    const tight = field.replace("h-[52px]", "h-12");
    return (
      <div className="site s-ocean relative min-h-[100dvh] overflow-x-clip">
        <div aria-hidden className="s-gridbg-dark" />
        <div className="relative mx-auto w-full max-w-[440px] px-4 pb-8 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/atlas-engine-logo-navy.png" alt="Atlas Engine" width={1315} height={494} className="h-5 w-auto brightness-0 invert" />
          <div className="mt-4 text-center">
            <h1 className="text-[25px] font-bold leading-[1.12] tracking-[-0.025em] text-white sm:text-[30px]">
              <Check className="mb-1 mr-1 inline h-6 w-6 text-[#BFE0FF]" aria-hidden />Done! Where should we send it?
            </h1>
            <p className="mt-1.5 flex justify-center text-[14px] text-white/80"><span className="min-w-0 truncate">{name}</span><span className="shrink-0">&apos;s app opens right after.</span></p>
          </div>
          <div className="relative mt-3">
            {/* Their own app (logo, photo, color), soft-blurred behind the form: it's real and it's theirs. */}
            {still && (
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 flex h-[150px] justify-center overflow-hidden opacity-90 blur-[3px] [mask-image:linear-gradient(to_bottom,#000_45%,transparent)]">
                <div className="origin-top scale-[.8]"><AppPhoneStill {...still} label={false} tilt={false} /></div>
              </div>
            )}
            <form onSubmit={submitClaim} noValidate className={`relative ${still ? "pt-[72px]" : ""}`} aria-label="Where should we send your app?">
              {honeypot}
              <div className="rounded-[24px] bg-white p-4 text-left shadow-[0_30px_70px_-30px_rgba(2,10,40,.9)] ring-1 ring-black/5">
                <label className={small} htmlFor="pv-claim-email">Email</label>
                <input id="pv-claim-email" className={`${tight} mt-1`} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next"
                  placeholder="you@yourspa.com" value={contact.email} onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))} />
                <label className={`${small} mt-3`} htmlFor="pv-claim-mobile">Mobile</label>
                <input id="pv-claim-mobile" className={`${tight} mt-1`} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(555) 555-0123" enterKeyHint="go"
                  value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} />
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#F4F7FB] px-3 py-2.5">
                  <input type="checkbox" name="sms_consent" className="mt-0.5 h-4 w-4 shrink-0 accent-[#0B5FD6]" checked={contact.consent} onChange={(e) => setContact((c) => ({ ...c, consent: e.target.checked }))} />
                  <span className="text-[12.5px] leading-snug text-[#3A4A5C]">
                    <b className="font-semibold text-[#0B1B2B]">Text me my app link and call reminders</b> from Atlas Engine. Optional.
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-[#6B7889]">Msg &amp; data rates may apply. Msg frequency varies. Reply STOP to opt out, HELP for help. <a href={SMS_TERMS_URL} target="_blank" className="underline">Terms</a> · <a href={SMS_PRIVACY_URL} target="_blank" className="underline">Privacy</a></span>
                  </span>
                </label>
                {stepError && <p role="alert" className="mt-2.5 text-[14px] font-medium text-rose-600">{stepError}</p>}
                <button type="submit" disabled={busy} className={`${primaryBtn} mt-3 !h-[52px]`}>
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}See my app <ArrowRight className="h-5 w-5" aria-hidden />
                </button>
              </div>
              <p className="mt-3 text-center text-[12px] text-white/70">Free. We never sell or share your info.</p>
            </form>
          </div>
        </div>
      </div>
    );
  }
  if (step === "ready" && preview) {
    return (
      <StepShell step="ready" title={spa ? `${spa.main}'s app is ready.` : "Your app is ready."}>
        <div className="flex flex-col items-center pt-6 text-center">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-[#39A0FF] to-[#06318F] text-white shadow-[0_20px_40px_-20px_rgba(6,49,143,.8)]"><Check className="h-10 w-10" aria-hidden /></span>
          <p className="mt-6 max-w-[30ch] text-[17px] text-[#3A4A5C]">{spa?.main ?? "Your spa"}&apos;s own patient app, with your logo, colors and treatments.</p>
          {/* Audit step 5: one ask. This screen only shows while their app loads. */}
          <a href={preview.url} className={`${primaryBtn} mt-8`}>Open my app</a>
        </div>
      </StepShell>
    );
  }
  return null;
}


