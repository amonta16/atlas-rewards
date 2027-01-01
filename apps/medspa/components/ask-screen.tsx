"use client";
/**
 * CP-342 · The Ask tab. One screen with three views, kept in the address so Back works:
 *   welcome        the clinic's own person, a question box and a few starters
 *   ?view=chat     the AI assistant, always labelled as one
 *   ?team=1        messages with the clinic's team (also where a "… replied" notification lands)
 * Moving between the welcome and a conversation is one motion, both ways (CP-343, ask-motion.ts).
 * The AI conversation stays in this tab's memory and is never stored; team messages are.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { optimizedUrl } from "@atlas/core/img";
import type { AskAction, AskAnswer } from "@atlas/core/ask";
import type { AskCard, AskWelcome } from "@/lib/ask";
import type { BookingOptions } from "@/lib/medspa";
import { clearDemoChat } from "@/lib/demo-chat";
import { shortName } from "@/lib/format";
import { pushState, turnOnPush } from "@/lib/push-client";
import { teamChat, type ChatMsg, type TeamChat } from "@/lib/team-chat";
import { ActionButton } from "./action-sheet";
import { ASK_OPEN_MS, useAskMotion } from "./ask-motion";
import { useGate } from "./gate";
import { GlideLink } from "./glide";
import { IcBack, IcBell, IcChat, IcPhone } from "./icons";
import { Portal } from "./portal";
import { useKeyboard } from "./use-keyboard";

export type AskScreenProps = {
  slug: string; clinicId: string; clinicName: string; iconUrl: string | null; phone: string | null; booking: BookingOptions; welcome: AskWelcome;
  /** False when the clinic has paused Ask: an old conversation can still be read. */
  on: boolean;
  patient: { signedIn: boolean; userId: string | null; name: string | null; phone: string | null };
  agreed: boolean;
};
type Msg = { id: number; q?: string; answer?: AskAnswer; cards?: AskCard[]; need?: "signin"; failed?: string };

/** The AI conversation, per clinic, until the app is closed or the patient signs out. */
const kept = new Map<string, Msg[]>();
let nextId = 1;
export const ASK_READ = "ms-ask-read";
const chip = "inline-flex h-11 items-center rounded-full bg-[var(--p-soft)] px-4 text-left text-[14px] font-semibold text-[var(--p-deep)] transition active:scale-[0.97]";

export function AskScreen(props: AskScreenProps) {
  const { slug, clinicId, clinicName, welcome, on, patient } = props;
  const params = useSearchParams(), path = usePathname() ?? `/${slug}/ask`, router = useRouter();
  const view = params?.get("team") ? "team" : params?.get("view") === "chat" && on ? "chat" : "welcome";
  const { require } = useGate();
  const who = `${slug}:${patient.userId ?? (patient.signedIn ? "demo" : "guest")}`;
  const [msgs, setMsgs] = useState<Msg[]>(() => kept.get(who) ?? []);
  const [typing, setTyping] = useState(false);
  const stage = useAskMotion(view);
  // "Back to your chat" is decided on arriving at the welcome screen, so it never pops in while a first question is leaving it.
  const [arrived, setArrived] = useState({ view, chat: msgs.length > 0 });
  if (arrived.view !== view) setArrived({ view, chat: view === "welcome" ? msgs.length > 0 : arrived.chat });
  const [draft, setDraft] = useState("");
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const agreed = useRef(props.agreed);
  const replier = welcome.person?.first ?? null;
  const team = useMemo(() => teamChat({ slug, clinicId, userId: patient.userId, name: patient.name, phone: patient.phone, replier }), [slug, clinicId, patient.userId, patient.name, patient.phone, replier]);

  useEffect(() => { for (const k of Array.from(kept.keys())) if (k.startsWith(`${slug}:`) && k !== who) kept.delete(k); setMsgs(kept.get(who) ?? []); }, [who, slug]);
  useEffect(() => { if (clinicId === "example" && !patient.signedIn) clearDemoChat(slug); }, [clinicId, patient.signedIn, slug]);
  const put = useCallback((f: (m: Msg[]) => Msg[]) => setMsgs((m) => { const n = f(m).slice(-60); kept.set(who, n); return n; }), [who]);

  /** Push from the welcome screen, replace between the two chats: Back always returns to the welcome screen. */
  const go = (to: "chat" | "team") => {
    const url = `${path}?${to === "team" ? "team=1" : "view=chat"}`;
    if (view === "welcome") window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  };
  const back = () => { stage.mark(); if (window.history.length > 1 && cameFromWelcome.current) router.back(); else window.history.replaceState(null, "", path); };
  const cameFromWelcome = useRef(false);
  useEffect(() => { if (view === "welcome") cameFromWelcome.current = true; }, [view]);
  // Tapping the Ask tab inside a conversation is the same as Back.
  const toWelcome = useRef(back);
  toWelcome.current = back;
  useEffect(() => {
    if (view === "welcome") return;
    const tap = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !(e.target as Element | null)?.closest?.(`a[data-glide-tab-url="/${slug}/ask"]`)) return;
      e.preventDefault(); toWelcome.current();
    };
    document.addEventListener("click", tap, true);
    return () => document.removeEventListener("click", tap, true);
  }, [view, slug]);

  async function ask(text: string, again = false, tapped?: Element | null) {
    const q = text.replace(/\s+/g, " ").trim();
    if (!q || typing) return;
    const ready = view === "welcome" ? new Promise((r) => setTimeout(r, ASK_OPEN_MS)) : null;
    if (view !== "chat") { stage.mark(tapped); go("chat"); }
    const earlier = pairs(msgs);
    if (!again) put((m) => [...m, { id: nextId++, q }]);
    setTyping(true);
    try {
      const res = await fetch(`/api/${slug}/ask`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, earlier }) });
      const d = (await res.json().catch(() => ({}))) as { answer?: AskAnswer; cards?: AskCard[]; need?: "signin" | "consent"; error?: string };
      await ready;
      if (!res.ok || !d.answer) throw new Error(d.error || "");
      if (d.need === "consent" && !agreed.current) setConsentFor(q); // answered after they choose
      else put((m) => [...m, { id: nextId++, answer: d.answer, cards: d.cards ?? [], need: d.need === "signin" ? "signin" : undefined }]);
    } catch (e) {
      put((m) => [...m, { id: nextId++, failed: (e as Error).message && !/fetch|network|load failed/i.test((e as Error).message) ? (e as Error).message : "That didn't go through. Check your connection and try again." }]);
    }
    setTyping(false);
  }

  /** Opens the team conversation, carrying the question over for them to look at and send. */
  const toTeam = (text = "") => require(() => { if (text) setDraft(text); stage.mark(); go("team"); });

  async function agree(yes: boolean) {
    const q = consentFor!;
    if (!yes) { setConsentFor(null); put((m) => [...m, { id: nextId++, answer: { text: "No problem. You can send that one to the team instead.", cards: [], actions: props.phone ? ["team", "call"] : ["team"], from: "person" }, cards: [] }]); return; }
    await team.agree();
    agreed.current = true; setConsentFor(null);
    void ask(q, true);
  }

  const inTeam = stage.chat === "team";
  return (
    <div ref={stage.root}>
      {(view === "welcome" || stage.moving) && <Welcome {...props} chatting={arrived.chat && msgs.length > 0} onAsk={(q, el) => void ask(q, false, el)} onTeam={() => toTeam()} onChat={() => { stage.mark(); go("chat"); }} />}
      {(view !== "welcome" || stage.moving) && (
        <ChatFrame
          {...props} back={back} status={inTeam ? "Messages with the team" : "AI assistant, not a person"} leaving={view === "welcome"} tall={stage.moving ? stage.tall : 0}
          composer={inTeam
            ? on && patient.signedIn ? <Composer key="team" label="Message the team" value={draft} onChange={setDraft} limit={2000} onSend={async (t) => { await team.send(t); setDraft(""); window.dispatchEvent(new Event("ms-chat-sent")); }} note="Not for emergencies. If it's urgent, call 911." /> : null
            : <Composer key="ai" label="Ask a question" limit={500} busy={typing} onSend={(t) => { void ask(t); }} note={<>Answers come from the clinic&apos;s menu. <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => toTeam()}>Message the team</button></>} />}
        >
          {inTeam
            ? <Team {...props} api={team} onAsk={on ? () => go("chat") : null} />
            : <Answers {...props} msgs={msgs} typing={typing} onTeam={toTeam} onAsk={(q) => void ask(q)} onAgain={(q) => { put((m) => m.slice(0, -1)); void ask(q, true); }} />}
        </ChatFrame>
      )}
      {consentFor && <Consent clinicName={clinicName} onDone={agree} />}
    </div>
  );
}

/** The last few question-and-answer pairs, so "how long does that take?" makes sense. */
function pairs(msgs: Msg[]) {
  const out: { q: string; a: string }[] = [];
  msgs.forEach((m, i) => { const a = msgs[i + 1]?.answer; if (m.q && a && a.from !== "person") out.push({ q: m.q, a: a.text }); });
  return out.slice(-4);
}

/* ───────────── welcome ───────────── */

function Welcome({ welcome, clinicName, on, chatting, onAsk, onTeam, onChat }: AskScreenProps & { chatting: boolean; onAsk: (q: string, from: Element | null) => void; onTeam: () => void; onChat: () => void }) {
  const [q, setQ] = useState("");
  return (
    <section className="relative">
      <div data-ask="photo" className="relative overflow-hidden bg-tint" style={{ height: "clamp(210px, calc(100svh - 404px), 480px)" }}>
        {welcome.photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedUrl(welcome.photo, 1000)} alt={welcome.person ? `${welcome.person.first}${welcome.person.title ? `, ${welcome.person.title}` : ""}` : clinicName} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 30%" }} fetchPriority="high" decoding="sync" />
        )}
        {/* Keeps the phone's clock and battery readable over a dark photo. */}
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-white/70 to-white/0" style={{ height: "calc(env(safe-area-inset-top, 0px) * 1.5)" }} />
      </div>
      <div data-ask="sheet" className="relative -mt-7 rounded-t-[28px] bg-white px-5 pb-4 pt-6">
        <div data-ask="say">
          <h1 tabIndex={-1} className="text-[28px] font-semibold leading-[1.12] tracking-[-0.025em] outline-none">{welcome.heading}</h1>
          <p className="mt-1.5 text-[16px] text-sub">What can we help you with?</p>
        </div>
        <form data-ask="pill" className="mt-4 flex h-[54px] items-center gap-1.5 rounded-[27px] bg-white pl-[18px] pr-[5px] shadow-card ring-1 ring-[#DDE0E3] focus-within:ring-2 focus-within:ring-ink/70" onSubmit={(e) => { e.preventDefault(); if (q.trim()) onAsk(q, e.currentTarget); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} aria-label="Ask a question" placeholder="Ask a question" enterKeyHint="send" autoComplete="off" className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint" />
          <SendButton disabled={!q.trim()} />
        </form>
        <div data-ask="say">
          {(welcome.starters.length > 0 || chatting) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {chatting && <button type="button" className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-white transition active:scale-[0.97]" onClick={onChat}><IcChat className="h-[18px] w-[18px]" />Back to your chat</button>}
              {welcome.starters.map((s) => <button key={s} type="button" className={chip} onClick={(e) => onAsk(s, e.currentTarget)}>{s}</button>)}
            </div>
          )}
          <p className="mt-2 flex flex-wrap items-center text-[13.5px] text-sub">{on && <span className="mr-1">Our AI assistant answers first.</span>}
            <button type="button" onClick={onTeam} className="h-11 font-semibold text-ink underline underline-offset-[3px]">Message the team</button></p>
        </div>
      </div>
    </section>
  );
}

function SendButton({ disabled }: { disabled: boolean }) {
  return (
    <button type="submit" aria-label="Send" disabled={disabled} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black text-white transition active:scale-95 disabled:bg-[#B4B8C2]">
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
    </button>
  );
}

/* ───────────── the chat frame ───────────── */

/**
 * Full-height chat above the tab bar. With the keyboard open it fills exactly what's left of the screen
 * and covers the tab bar, so the box being typed in is always in view (iOS moves the page instead of resizing it).
 */
function ChatFrame({ clinicName, iconUrl, phone, back, status, composer, leaving, tall, children }: AskScreenProps & {
  back: () => void; status: string; composer: React.ReactNode; children: React.ReactNode;
  /** Sliding away: no more taps. */
  leaving: boolean;
  /** Set while the screen is opening or closing: the height to draw at, whatever the keyboard is doing. */
  tall: number;
}) {
  const typing = useKeyboard(), kb = tall ? null : typing;
  return (
    <section className={`fixed inset-x-0 mx-auto flex max-w-md flex-col ${kb ? "z-50" : tall ? "top-0 z-30" : "bottom-0 top-0 z-30"} ${leaving ? "pointer-events-none" : ""}`} style={tall ? { height: tall } : kb ?? undefined}>
      <div data-ask="slab" aria-hidden className="absolute inset-0 bg-page" />
      <header data-ask="head" className="relative flex shrink-0 items-center gap-2 border-b border-line bg-white px-2 pb-2.5" style={{ paddingTop: "calc(0.6rem + env(safe-area-inset-top, 0px))" }}>
        <button type="button" onClick={back} aria-label="Back to the start" className="group grid h-11 w-11 shrink-0 place-items-center"><span className="grid h-10 w-10 place-items-center rounded-full bg-page transition group-active:scale-90"><IcBack className="h-5 w-5" strokeWidth={2.2} /></span></button>
        <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[11px] bg-[var(--p-deep)] text-[17px] font-semibold text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {iconUrl ? <img src={optimizedUrl(iconUrl, 120)} alt="" className="h-full w-full bg-white object-contain" /> : clinicName.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h1 tabIndex={-1} className="truncate text-[16px] font-semibold leading-tight outline-none">{clinicName}</h1>
          <p className="truncate text-[13px] text-sub">{status}</p>
        </div>
        {phone && <a href={`tel:${phone}`} aria-label={`Call ${clinicName}`} className="mr-1 grid h-11 w-11 shrink-0 place-items-center"><IcPhone className="h-[22px] w-[22px]" /></a>}
      </header>
      {children}
      <div className="relative shrink-0 px-5 pt-2" style={{ paddingBottom: kb ? 8 : "calc(5.1rem + env(safe-area-inset-bottom, 0px))" }}>{composer}</div>
    </section>
  );
}

function Composer({ label, value, onChange, limit, busy, onSend, note }: { label: string; value?: string; onChange?: (v: string) => void; limit: number; busy?: boolean; onSend: (text: string) => void | Promise<void>; note: React.ReactNode }) {
  const [own, setOwn] = useState("");
  const text = value ?? own, set = onChange ?? setOwn;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 128)}px`; } }, [text]);
  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const t = text.trim();
    if (!t || sending || busy) return;
    setSending(true); setError(null);
    try { const r = onSend(t); if (r) await r; else set(""); } catch (x) { setError((x as Error).message); }
    setSending(false);
  }
  return (
    <form onSubmit={send}>
      {error && <p role="alert" className="mb-2 rounded-[14px] bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-700">{error}</p>}
      <div data-ask="box" className="flex min-h-[54px] items-end gap-1.5 rounded-[27px] bg-white py-[5px] pl-[18px] pr-[5px] shadow-card ring-1 ring-[#DDE0E3] focus-within:ring-2 focus-within:ring-ink/70">
        <textarea ref={box} rows={1} value={text} maxLength={limit} aria-label={label} placeholder={label} enterKeyHint="send"
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover)").matches) { e.preventDefault(); void send(); } }}
          className="no-scrollbar min-w-0 flex-1 resize-none self-center bg-transparent py-2.5 text-[16px] leading-[22px] outline-none placeholder:text-faint" />
        <SendButton disabled={!text.trim() || sending || !!busy} />
      </div>
      <p data-ask="note" className="py-1.5 text-center text-[12.5px] leading-snug text-sub">{note}</p>
    </form>
  );
}

/** A scrolling list that stays at the newest message. */
function Scroller({ count, children }: { count: unknown; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), first = useRef(true);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: first.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    first.current = false;
  }, [count]);
  return <div ref={ref} role="log" aria-live="polite" data-ask="log" className="no-scrollbar relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5">{children}</div>;
}
const Mine = ({ children }: { children: React.ReactNode }) => <p data-ask-mine className="ml-auto w-fit max-w-[82%] animate-rise whitespace-pre-wrap break-words rounded-[20px] rounded-br-[6px] bg-ink px-4 py-2.5 text-[15.5px] leading-[1.42] text-white">{children}</p>;

/* ───────────── the AI assistant ───────────── */

function Answers({ slug, phone, booking, clinicName, welcome, msgs, typing, onTeam, onAsk, onAgain }: AskScreenProps & { msgs: Msg[]; typing: boolean; onTeam: (q?: string) => void; onAsk: (q: string) => void; onAgain: (q: string) => void }) {
  const button = (a: AskAction, q: string, answer: AskAnswer) => {
    if (a === "team") return <button key={a} type="button" className={chip} onClick={() => onTeam(answer.from === "person" ? q : "")}>Message the team</button>;
    if (a === "call") return phone ? <a key={a} href={`tel:${phone}`} className={chip}>Call the clinic</a> : null;
    if (a === "book") return <ActionButton key={a} label="Book" className={chip} options={booking} sheet={{ title: `Book at ${clinicName}`, body: "Pick the way that suits you." }} />;
    return <Link key={a} href={a === "plans" ? `/${slug}/shop?tab=memberships` : `/${slug}/rewards`} className={chip}>{a === "plans" ? "See memberships" : "See rewards"}</Link>;
  };
  return (
    <Scroller count={`${msgs.length}${typing}`}>
      {msgs.length === 0 && !typing && (
        <div className="pt-6 text-center">
          <p className="text-[17px] font-semibold">Ask about treatments, prices or booking</p>
          <p className="mx-auto mt-1 max-w-[30ch] text-[14.5px] leading-snug text-sub">I&apos;m an AI assistant. Anything about your health goes to the team.</p>
        </div>
      )}
      {msgs.map((m, i) => {
        if (m.q) return <Mine key={m.id}>{m.q}</Mine>;
        const q = [...msgs.slice(0, i)].reverse().find((x) => x.q)?.q ?? "";
        if (m.failed) return (
          <div key={m.id} className="animate-rise">
            <p className="text-[14px] text-sub">{m.failed}</p>
            {i === msgs.length - 1 && <button type="button" className={`${chip} mt-2`} onClick={() => onAgain(q)}>Try again</button>}
          </div>
        );
        const a = m.answer!;
        return (
          <div key={m.id} className="animate-rise">
            <p className="mb-1.5 text-[13px] font-medium text-sub">AI assistant</p>
            <p className="w-fit max-w-[86%] whitespace-pre-line break-words rounded-[20px] rounded-tl-[6px] bg-white px-4 py-2.5 text-[15.5px] leading-[1.45] ring-1 ring-line">{a.text}</p>
            {(m.cards ?? []).map((c) => <Card key={c.key} c={c} />)}
            {(a.actions.length > 0 || m.need) && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {m.need === "signin" && <Link href={`/${slug}/login?next=/${slug}/ask`} className={chip}>Sign in to ask more</Link>}
                {a.actions.map((x) => button(x, q, a))}
              </div>
            )}
          </div>
        );
      })}
      {msgs.length === 0 && !typing && welcome.starters.length > 0 && <div className="flex flex-wrap justify-center gap-2">{welcome.starters.map((s) => <button key={s} type="button" className={chip} onClick={() => onAsk(s)}>{s}</button>)}</div>}
      {typing && <p className="text-[14px] text-sub">Looking that up...</p>}
    </Scroller>
  );
}

function Card({ c }: { c: AskCard }) {
  return (
    <div className="mt-2.5 flex max-w-[340px] items-center gap-3 rounded-[18px] bg-white p-2.5 ring-1 ring-line">
      <GlideLink glideKey={c.key} href={c.href} className="flex min-w-0 flex-1 items-center gap-3">
        <span data-glide="media" className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[12px] bg-tint">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {c.image && <img src={optimizedUrl(c.image, 180)} alt="" className="h-full w-full object-cover" />}
        </span>
        <span className="min-w-0">
          <span data-glide="title" className="line-clamp-2 w-fit text-[15.5px] font-semibold leading-snug">{c.name}</span>
          <span className="mt-0.5 block text-[13.5px] text-sub">{c.price}{c.minutes > 0 ? ` · ${c.minutes} min` : ""}</span>
        </span>
      </GlideLink>
      {c.key.startsWith("t:")
        ? <ActionButton label="Book" className="h-11 shrink-0 rounded-full bg-black px-4 text-[14px] font-semibold text-white transition active:scale-95" options={c.options} sheet={{ title: `Book ${c.name}`, body: `${c.minutes > 0 ? `${c.minutes} minutes · ` : ""}${c.price}` }} />
        : <Link href={c.href} className="grid h-11 shrink-0 place-items-center rounded-full bg-black px-4 text-[14px] font-semibold text-white">View</Link>}
    </div>
  );
}

function Consent({ clinicName, onDone }: { clinicName: string; onDone: (yes: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const yes = async () => { setBusy(true); setError(null); try { await onDone(true); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] animate-fade bg-black/40">
        <div role="dialog" aria-modal aria-labelledby="ask-consent" className="absolute inset-x-0 bottom-0 mx-auto max-w-md animate-sheet rounded-t-[26px] bg-white px-5 pt-6" style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}>
          <h2 id="ask-consent" className="text-[22px] font-semibold leading-tight tracking-[-0.01em]">Before the AI assistant answers</h2>
          <ul className="mt-3 space-y-2.5 text-[15px] leading-snug text-sub">
            <li>To answer, your question and your last few in this chat are sent to Anthropic, the company behind our AI.</li>
            <li>We don&apos;t send your name, and we take out phone numbers and emails. We don&apos;t keep the chat.</li>
            <li>Please leave out health details. The assistant can be wrong and doesn&apos;t give medical advice. For that, message the team at {clinicName}.</li>
          </ul>
          <p className="mt-3 text-[13.5px] text-sub">More in our <a className="font-semibold text-ink underline underline-offset-2" href="https://www.atlas-engine.app/legal/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>
          {error && <p role="alert" className="mt-3 text-[14px] text-red-700">{error}</p>}
          <button type="button" className="btn-ink mt-5" disabled={busy} onClick={yes}>{busy ? "One moment…" : "Agree and continue"}</button>
          <button type="button" className="mt-1 h-12 w-full text-[15.5px] font-medium text-sub" disabled={busy} onClick={() => void onDone(false)}>No thanks</button>
        </div>
      </div>
    </Portal>
  );
}

/* ───────────── the team ───────────── */

const dayOf = (iso: string) => { const d = new Date(iso), n = new Date(); return d.toDateString() === n.toDateString() ? "Today" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
/** "Dana" wrote it when the author is Dana Ruiz; "Dr. Ruiz" when it's Dr. Dana Ruiz or Dana Ruiz. */
const samePerson = (welcome: string, author: string | null) => {
  const words = (s: string) => s.toLowerCase().replace(/^dr\.?\s+/, "").split(/\s+/).filter(Boolean);
  const a = words(author ?? ""), w = words(welcome);
  return w.length > 0 && w.every((x) => a.includes(x));
};
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function Team({ api, clinicId, clinicName, patient, welcome, on, onAsk }: AskScreenProps & { api: TeamChat; onAsk: (() => void) | null }) {
  const [msgs, setMsgs] = useState<ChatMsg[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [push, setPush] = useState<"ask" | "done" | null>(null);
  const { require } = useGate();
  const demo = clinicId === "example";

  const load = useCallback(async () => {
    if (!patient.signedIn) return;
    try {
      const m = await api.load();
      setError(null);
      setMsgs((old) => (old && old.length === m.length && old[old.length - 1]?.id === m[m.length - 1]?.id ? old : m));
      const last = [...m].reverse().find((x) => x.fromTeam);
      // Only what is really on screen counts as read: not while the app is in the background.
      if (last && document.visibilityState === "visible") { await api.read(last.at); window.dispatchEvent(new Event(ASK_READ)); }
    } catch (e) { setError((e as Error).message); }
  }, [api, patient.signedIn]);
  useEffect(() => {
    void load();
    const sent = () => { void load(); pushState(demo, clinicId).then((s) => { if (s === "off") setPush("ask"); }).catch(() => {}); };
    window.addEventListener("ms-chat-sent", sent);
    const stop = api.watch(() => void load());
    return () => { stop(); window.removeEventListener("ms-chat-sent", sent); };
  }, [api, load, demo, clinicId]);

  if (!patient.signedIn) return (
    <Scroller count={0}>
      <div className="pt-10 text-center">
        <p className="text-[19px] font-semibold">Sign in to see your messages</p>
        <p className="mx-auto mt-1 max-w-[30ch] text-[14.5px] leading-snug text-sub">The team at {clinicName} answers you here.</p>
        <button type="button" className="btn-ink mx-auto mt-5 max-w-[260px]" onClick={() => require(() => {})}>Sign in</button>
      </div>
    </Scroller>
  );
  let day = "", prev = "";
  const mine = !!msgs?.length && !msgs[msgs.length - 1].fromTeam; // a real true/false: a bare 0 would be drawn
  return (
    <Scroller count={`${msgs?.length ?? "wait"}${push ?? ""}`}>
      {msgs === null && !error && <p className="pt-8 text-center text-[14px] text-sub">Loading…</p>}
      {error && <p role="alert" className="pt-8 text-center text-[14px] text-sub">{error} <button type="button" className="font-semibold text-ink underline" onClick={() => void load()}>Try again</button></p>}
      {msgs?.length === 0 && (
        <div className="animate-rise pt-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white shadow-card"><IcChat className="h-6 w-6" /></span>
          <p className="mt-3 text-[18px] font-semibold">Write to the team</p>
          <p className="mx-auto mt-1 max-w-[32ch] text-[14.5px] leading-snug text-sub">A person at {clinicName} reads this{welcome.replyTime ? `. They usually reply ${welcome.replyTime.replace(/\.$/, "")}.` : " and replies here."}</p>
        </div>
      )}
      {msgs?.map((m) => {
        const d = dayOf(m.at), showDay = d !== day; day = d;
        const first = shortName(m.author), by = m.fromTeam ? first ?? "The team" : "me", showWho = m.fromTeam && (by !== prev || showDay); prev = by;
        // The photo belongs to one person: it shows only on that person's own replies.
        const person = welcome.person && samePerson(welcome.person.first, m.author) ? welcome.person : null;
        return (
          <div key={m.id}>
            {showDay && <p className="mb-3 text-center text-[12.5px] font-medium text-sub">{d}</p>}
            {m.fromTeam ? (
              <div className="animate-rise">
                {showWho && (
                  <div className="mb-2 flex items-center gap-2.5">
                    <span className="grid h-[46px] w-[46px] shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--p-deep)] text-[17px] font-semibold text-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {person ? <img src={optimizedUrl(person.photo, 180)} alt="" className="h-full w-full object-cover" style={{ objectPosition: "50% 20%" }} /> : by.slice(0, 1).toUpperCase()}
                    </span>
                    <span><b className="block text-[15px] font-semibold leading-tight">{by}</b><span className="text-[13px] text-sub">{person?.title || `${clinicName} team`}</span></span>
                  </div>
                )}
                <p className="w-fit max-w-[86%] whitespace-pre-wrap break-words rounded-[20px] rounded-tl-[6px] bg-[var(--p-soft)] px-4 py-2.5 text-[15.5px] leading-[1.45]">{m.body}</p>
              </div>
            ) : <Mine>{m.body}</Mine>}
            <p className={`mt-1 text-[12px] text-sub ${m.fromTeam ? "pl-1" : "pr-1 text-right"}`}>{timeOf(m.at)}</p>
          </div>
        );
      })}
      {mine && <p className="text-center text-[13.5px] leading-snug text-sub">Sent to the team. {welcome.replyTime ? `They usually reply ${welcome.replyTime.replace(/\.$/, "")}.` : "They'll reply here."}</p>}
      {push === "ask" && (
        <button type="button" className="mx-auto flex h-11 items-center gap-2 rounded-full bg-white px-4 text-[14px] font-semibold shadow-card" onClick={async () => { const s = await turnOnPush(clinicId, { demo, clinicName }).catch(() => "off"); setPush(s === "on" ? "done" : null); }}>
          <IcBell className="h-5 w-5" />Tell me when they reply
        </button>
      )}
      {push === "done" && <p className="text-center text-[13.5px] text-sub">Notifications are on. We&apos;ll tell you when they reply.</p>}
      {!on && <p className="text-center text-[13.5px] leading-snug text-sub">Messages are off right now. Please call the clinic.</p>}
      {on && onAsk && msgs?.length === 0 && <p className="text-center"><button type="button" className="h-11 text-[14px] font-semibold underline underline-offset-2" onClick={onAsk}>Ask the AI assistant instead</button></p>}
    </Scroller>
  );
}
