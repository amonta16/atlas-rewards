"use client";
/**
 * CP-342 · Messages: what patients write from the Ask tab ("Message the team").
 * Conversations waiting for an answer come first. The open one is in the address (&chat=…), so Back returns to the list.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatPhone, shortName } from "@/lib/format";
import type { DeskApi, DeskMember, DeskMessage, InboxRow } from "@/lib/desk-api";
import { IcBack, IcChat, IcPhone, IcUser } from "../icons";
import { useKeyboard } from "../use-keyboard";

const shadow = "shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]";
const initials = (n: string | null) => (n ?? "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const dayOf = (iso: string) => { const d = new Date(iso), n = new Date(), y = new Date(Date.now() - 86_400_000); return d.toDateString() === n.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const shortTime = (iso: string) => (dayOf(iso) === "Today" ? timeOf(iso) : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
const waited = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000)); return m < 1 ? "just now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} hr` : `${Math.round(m / 1440)} ${Math.round(m / 1440) === 1 ? "day" : "days"}`; };
const memberOf = (r: InboxRow): DeskMember | null => (r.membership_id ? { membership_id: r.membership_id, user_id: r.user_id, full_name: r.full_name, email: r.email, phone: r.phone, points_balance: r.points_balance, tier: null, joined_at: r.joined_at, visit_count: r.visit_count } : null);

export function MessagesView({ api, askOn, staffName, tick, say, onChanged, onOpen, onSetup }: {
  api: DeskApi; askOn: boolean; staffName: string;
  /** Goes up when a message arrives. */
  tick: number;
  say: (t: string) => void; onChanged: () => void; onOpen: (m: DeskMember) => void;
  /** Managers: App Builder → Ask. */
  onSetup?: () => void;
}) {
  const params = useSearchParams();
  const chat = params?.get("chat") ?? null;
  const [rows, setRows] = useState<InboxRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const drafts = useRef(new Map<string, string>());
  const pushed = useRef(false);

  const load = useCallback(() => { api.inbox().then((r) => { setRows(r); setError(null); }).catch((e) => setError((e as Error).message)); }, [api]);
  useEffect(() => { load(); }, [load, tick]);
  const changed = useCallback(() => { load(); onChanged(); }, [load, onChanged]);

  const open = (id: string) => {
    const u = new URL(window.location.href);
    u.searchParams.set("view", "messages"); u.searchParams.set("chat", id);
    if (chat) window.history.replaceState(null, "", u.pathname + u.search);
    else { pushed.current = true; window.history.pushState(null, "", u.pathname + u.search); }
  };
  const close = () => {
    if (pushed.current) { pushed.current = false; window.history.back(); return; }
    const u = new URL(window.location.href); u.searchParams.delete("chat");
    window.history.replaceState(null, "", u.pathname + u.search);
  };

  const current = rows?.find((r) => r.user_id === chat) ?? null;
  const waiting = rows?.filter((r) => r.waiting_since).length ?? 0;
  if (error && !rows) return <p role="alert" className={`rounded-[24px] bg-white px-6 py-10 text-center text-[15px] text-sub ${shadow}`}>{error} <button type="button" onClick={load} className="font-semibold text-brand">Try again</button></p>;
  if (!rows) return <p className="py-10 text-center text-[14.5px] text-sub">Loading…</p>;
  if (!rows.length) return (
    <div className={`rounded-[24px] bg-white px-6 py-12 text-center ${shadow}`}>
      <IcChat className="mx-auto h-8 w-8 text-sub" />
      <p className="mt-3 text-[17px] font-semibold">No messages yet</p>
      <p className="mx-auto mt-1 max-w-[46ch] text-[14.5px] leading-snug text-sub">{askOn ? "When a patient taps Message the team in your app, it shows up here." : "Turn on Ask and patients can message your team from your app."}</p>
      {!askOn && onSetup && <button type="button" onClick={onSetup} className="mt-5 h-11 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-white">Set up Ask</button>}
    </div>
  );
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <div className={chat ? "hidden lg:block" : ""}>
        <p className="mb-2.5 px-1 text-[13.5px] text-sub">{waiting ? <><b className="text-ink">{waiting} waiting</b> for an answer</> : "Everyone has an answer"}</p>
        <ul className={`overflow-hidden rounded-[22px] bg-white lg:max-h-[calc(100dvh-190px)] lg:overflow-y-auto ${shadow}`}>
          {rows.map((r) => (
            <li key={r.user_id} className="border-b border-line last:border-0">
              <button type="button" onClick={() => open(r.user_id)} aria-current={chat === r.user_id ? "true" : undefined} className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition ${chat === r.user_id ? "bg-tint" : "hover:bg-page"}`}>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-page text-[14px] font-semibold">{initials(r.full_name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate text-[15px] ${r.unread ? "font-bold" : "font-semibold"}`}>{r.full_name ?? (r.phone ? formatPhone(r.phone) : "Patient")}</span>
                    <span className="shrink-0 text-[12.5px] text-sub">{shortTime(r.last_at)}</span>
                  </span>
                  <span className={`mt-0.5 line-clamp-2 break-words text-[13.5px] leading-snug ${r.unread ? "text-ink" : "text-sub"}`}>{r.last_from_team ? "You: " : ""}{r.last_body}</span>
                  {r.waiting_since && <span className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand"><span className="h-2 w-2 rounded-full bg-brand" />Waiting {waited(r.waiting_since)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {current
        ? <Thread key={current.user_id} api={api} row={current} askOn={askOn} staffName={staffName} tick={tick} drafts={drafts.current} say={say} onChanged={changed} onClose={close} onOpen={onOpen} />
        : <div className={`hidden place-items-center rounded-[24px] bg-white text-[15px] text-sub lg:grid lg:h-[calc(100dvh-160px)] ${shadow}`}>Pick a conversation to read it</div>}
    </div>
  );
}

function Thread({ api, row, askOn, staffName, tick, drafts, say, onChanged, onClose, onOpen }: {
  api: DeskApi; row: InboxRow; askOn: boolean; staffName: string; tick: number; drafts: Map<string, string>;
  say: (t: string) => void; onChanged: () => void; onClose: () => void; onOpen: (m: DeskMember) => void;
}) {
  const id = row.user_id, name = row.full_name ?? (row.phone ? formatPhone(row.phone) : "Patient"), first = row.full_name?.split(" ")[0] ?? "the patient";
  const [msgs, setMsgs] = useState<DeskMessage[] | null>(null);
  const [text, setText] = useState(drafts.get(id) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), seen = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const m = await api.thread(id);
      setMsgs(m);
      const last = [...m].reverse().find((x) => !x.from_team);
      if (last && last.created_at !== seen.current && document.visibilityState === "visible") { seen.current = last.created_at; await api.threadSeen(id, last.created_at); onChanged(); }
    } catch (e) { setError((e as Error).message); }
  }, [api, id, onChanged]);
  useEffect(() => { void load(); }, [load, tick]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", back); return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs?.length]);
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 168)}px`; } }, [text]);
  const write = (v: string) => { setText(v); if (v) drafts.set(id, v); else drafts.delete(id); };

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setError(null);
    try { await api.reply(id, body); write(""); await load(); onChanged(); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  async function done() {
    setBusy(true); setError(null);
    try { await api.threadDone(id); onChanged(); say("Marked as answered"); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  const member = memberOf(row), kb = useKeyboard();
  let day = "";
  return (
    <section aria-label={`Conversation with ${name}`} style={kb ?? undefined}
      className={`fixed inset-x-0 z-40 flex flex-col overflow-hidden bg-white ${kb ? "" : "bottom-0 top-0"} lg:static lg:z-auto lg:h-[calc(100dvh-160px)] lg:min-h-[420px] lg:rounded-[24px] ${shadow}`}>
      <header className="flex items-center gap-3 border-b border-line px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] lg:px-5">
        <button type="button" onClick={onClose} aria-label="Back to all messages" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-page lg:hidden"><IcBack className="h-5 w-5" /></button>
        <span className="hidden h-11 w-11 shrink-0 place-items-center rounded-full bg-page text-[14px] font-semibold sm:grid">{initials(row.full_name)}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[16.5px] font-semibold">{name}</h2>
          <p className="truncate text-[13px] text-sub">{[row.phone ? formatPhone(row.phone) : null, `${row.visit_count} ${row.visit_count === 1 ? "visit" : "visits"}`, `${row.points_balance.toLocaleString("en-US")} points`].filter(Boolean).join(" · ")}</p>
        </div>
        {row.phone && <a href={`tel:${row.phone}`} aria-label={`Call ${name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-page"><IcPhone className="h-[18px] w-[18px]" /></a>}
        {member && <button type="button" onClick={() => onOpen(member)} aria-label={`Open ${name}'s profile`} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-page px-3 text-[13.5px] font-semibold"><IcUser className="h-[18px] w-[18px]" /><span className="hidden sm:inline">Profile</span></button>}
      </header>
      <div ref={list} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#FAFAFB] px-4 py-5 lg:px-6">
        {!msgs && !error && <p className="text-center text-[14px] text-sub">Loading…</p>}
        {msgs?.map((m) => {
          const d = dayOf(m.created_at), showDay = d !== day; day = d;
          return (
            <div key={m.id}>
              {showDay && <p className="mb-3 mt-1 text-center text-[12.5px] font-medium text-sub">{d}</p>}
              <div className={m.from_team ? "flex flex-col items-end" : ""}>
                <p className={`w-fit max-w-[82%] whitespace-pre-wrap break-words rounded-[18px] px-4 py-2.5 text-[15px] leading-[1.45] ${m.from_team ? "rounded-br-[6px] bg-ink text-white" : "rounded-tl-[6px] bg-white ring-1 ring-line"}`}>{m.body}</p>
                <p className="mt-1 text-[12px] text-sub">{m.from_team ? `${m.mine ? "You" : m.author_name ?? "Your team"} · ` : ""}{timeOf(m.created_at)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className={`border-t border-line px-3 pt-3 lg:px-5 ${kb ? "pb-2" : "pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"}`}>
        {error && <p role="alert" className="mb-2 rounded-[12px] bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-700">{error}</p>}
        <div className="flex items-end gap-2">
          <textarea ref={box} rows={1} value={text} maxLength={2000} aria-label={`Reply to ${name}`} placeholder={`Reply to ${first}`} onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover)").matches) { e.preventDefault(); void send(); } }}
            className="min-h-[46px] min-w-0 flex-1 resize-none rounded-[20px] bg-page px-4 py-[11px] text-[16px] leading-[24px] outline-none focus:ring-2 focus:ring-brand/40" />
          <button type="submit" disabled={busy || !text.trim()} className="h-[46px] shrink-0 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-white disabled:opacity-40">Send</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-[12.5px] text-sub">{askOn ? `Your reply shows ${shortName(staffName) ? `your name, ${shortName(staffName)}` : "your name"}. Keep medical advice for a call or visit.` : "Ask is off, so patients can't write back. They can still read your reply."}</p>
          {row.waiting_since && <button type="button" disabled={busy} onClick={done} className="h-9 text-[13px] font-semibold text-brand disabled:opacity-50">No reply needed</button>}
        </div>
      </form>
    </section>
  );
}
