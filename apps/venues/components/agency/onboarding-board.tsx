"use client";
/**
 * CP-295 · Admin → Onboarding. Every new client from paid to live, with the procedure and
 * links for each step, booking the onboarding call FOR the client, and owner invite links
 * (they pick their own password). Data: the CP-294 hub RPCs (hub_clinics, hub_set_step, …).
 * `demo` runs on sample clinics in memory (the local preview at /dev/onboarding).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus, Check, ChevronDown, Copy, ExternalLink, Link2, MessageCircle, Plus, ShieldCheck, Smartphone, Store, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  daysSince, nextStep, progress, stageOf, STAGES,
  type Addable, type BookReply, type OnbClinic, type OnbHome, type SlotsReply, type StepAction, type StepKey, type StepState,
} from "@/lib/onboarding";

// ── data ─────────────────────────────────────────────────────────────────────

export type BookBody = { business_id: string; start: string; name: string; email: string; phone: string; notes: string; any_time: boolean };
export interface OnbApi {
  home(): Promise<OnbHome>;
  addable(): Promise<Addable[]>;
  addClient(id: string): Promise<void>;
  archive(id: string): Promise<void>;
  setStep(id: string, key: StepKey, done: boolean): Promise<void>;
  setLead(id: string, user: string | null): Promise<void>;
  slots(id: string): Promise<SlotsReply>;
  book(b: BookBody): Promise<BookReply>;
  invite(id: string, email: string): Promise<{ url: string } | { error: string }>;
  /** A Stripe Checkout link for this clinic's plan (ties the payment to the clinic). */
  checkout(id: string, email: string): Promise<{ url: string } | { error: string }>;
}

function liveApi(): OnbApi {
  const sb = createClient();
  const rpc = async <T,>(fn: string, args?: Record<string, unknown>) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  };
  return {
    home: () => rpc<OnbHome>("hub_clinics"),
    addable: () => rpc<Addable[]>("hub_addable"),
    addClient: (id) => rpc("hub_add_client", { p_business_id: id }),
    archive: (id) => rpc("hub_archive_client", { p_business_id: id }),
    setStep: (id, key, done) => rpc("hub_set_step", { p_business_id: id, p_step: key, p_done: done }),
    setLead: (id, user) => rpc("hub_set_lead", { p_business_id: id, p_user: user }),
    slots: async (id) => {
      const r = await fetch(`/api/agency/onboarding/slots?business_id=${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Couldn't load times.");
      return r.json();
    },
    book: async (b) => {
      const r = await fetch("/api/agency/onboarding/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
      return r.json().catch(() => ({ ok: false, error: "Booking failed." }));
    },
    invite: async (id, email) => {
      const r = await fetch("/api/team/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, role: "business_manager", business_id: id }) });
      const j = await r.json().catch(() => ({}));
      return r.ok && j.url ? { url: j.url as string } : { error: (j.error as string) ?? "Couldn't make the invite." };
    },
    checkout: async (id, email) => {
      const r = await fetch("/api/agency/onboarding/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ business_id: id, email }) });
      const j = await r.json().catch(() => ({}));
      return r.ok && j.url ? { url: j.url as string } : { error: (j.error as string) ?? "Couldn't make the payment link." };
    },
  };
}

// Sample clinics for the local preview. Kept in this tab only.
function demoApi(): OnbApi {
  const H = 3600_000, D = 24 * H, iso = (ago: number) => new Date(Date.now() - ago).toISOString();
  const sig = (keys: StepKey[]) => Object.fromEntries(keys.map((k) => [k, true])) as Partial<Record<StepKey, boolean>>;
  const base = { icon_url: null, is_client: true, lead_user_id: "me", lead_name: "Andrew Montano", staff_seen_at: null, patients: 0, billing_status: "active", last_at: null, last_from_atlas: null };
  let clinics: OnbClinic[] = [
    { ...base, id: "d1", slug: "laguna-skin", name: "Laguna Skin Studio", added_at: iso(2 * H), kickoff_at: null, marks: {}, signals: sig(["paid"]), lead_user_id: null, lead_name: null },
    { ...base, id: "d2", slug: "willow", name: "Willow Aesthetics", added_at: iso(1 * D), kickoff_at: new Date(Date.now() + 26 * H).toISOString(), marks: {}, signals: sig(["paid", "kickoff"]) },
    { ...base, id: "d3", slug: "cedar-sage", name: "Cedar & Sage Med Spa", added_at: iso(4 * D), kickoff_at: iso(2 * D), marks: {}, signals: sig(["paid", "kickoff", "signed_in", "payouts", "treatments"]), staff_seen_at: iso(5 * H) },
    { ...base, id: "d4", slug: "halo", name: "Halo Wellness", added_at: iso(9 * D), kickoff_at: iso(7 * D), marks: {}, signals: sig(["paid", "kickoff", "signed_in", "payouts", "treatments", "booking", "welcome", "rewards", "gifts"]), staff_seen_at: iso(1 * D), lead_name: "Sofia Reyes", lead_user_id: "sofia" },
    { ...base, id: "d5", slug: "bluebell", name: "Bluebell Beauty Bar", added_at: iso(16 * D), kickoff_at: iso(14 * D), marks: { review: iso(12 * D), day7: iso(8 * D) }, signals: sig(["paid", "kickoff", "signed_in", "payouts", "treatments", "booking", "welcome", "rewards", "gifts", "first_patient"]), patients: 37, staff_seen_at: iso(3 * H) },
  ];
  let addable: Addable[] = [{ id: "a1", slug: "marisol", name: "Marisol Med Spa", icon_url: null }, { id: "a2", slug: "fernwood", name: "Fernwood Aesthetics", icon_url: null }];
  const edit = (id: string, f: (c: OnbClinic) => OnbClinic) => { clinics = clinics.map((c) => (c.id === id ? f(c) : c)); };
  const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 180));
  return {
    home: () => wait({ atlas: true, me: "me", name: "Andrew Montano", clinics: clinics.map((c) => ({ ...c })) }),
    addable: () => wait(addable),
    addClient: async (id) => {
      const a = addable.find((x) => x.id === id); if (!a) return;
      addable = addable.filter((x) => x.id !== id);
      clinics = [{ ...base, ...a, added_at: new Date().toISOString(), kickoff_at: null, marks: {}, signals: {} }, ...clinics];
    },
    archive: async (id) => { clinics = clinics.filter((c) => c.id !== id); },
    setStep: async (id, key, done) => edit(id, (c) => { const marks = { ...c.marks }; if (done) marks[key] = new Date().toISOString(); else delete marks[key]; return { ...c, marks }; }),
    setLead: async (id) => edit(id, (c) => ({ ...c, lead_user_id: "me", lead_name: "Andrew Montano" })),
    slots: async (id) => {
      const out: string[] = []; const now = new Date();
      for (let i = 1; out.length < 60 && i < 21; i++) {
        const d = new Date(now); d.setDate(now.getDate() + i); if ([0, 6].includes(d.getDay())) continue;
        for (let h = 9; h < 17; h += 1) if ((h * 7 + i) % 3) { d.setHours(h, (h + i) % 2 ? 30 : 0, 0, 0); out.push(d.toISOString()); }
      }
      const c = clinics.find((x) => x.id === id);
      return wait({ live: true, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, minutes: 45, slots: out, contact: { name: c?.id === "d1" ? "Maya Laguna" : "", email: c?.id === "d1" ? "maya@lagunaskin.com" : "", phone: "" } });
    },
    book: async (b) => { edit(b.business_id, (c) => ({ ...c, kickoff_at: b.start, signals: { ...c.signals, kickoff: true } })); return wait({ ok: true as const, kickoff_at: b.start, calendar: true, meetUrl: "https://meet.google.com/abc-defg-hij" }); },
    invite: async () => wait({ url: "https://atlas-engine.app/accept-invitation/sample-invite" }),
    checkout: async () => wait({ url: "https://checkout.stripe.com/c/pay/sample-link" }),
  };
}

// ── board ────────────────────────────────────────────────────────────────────

type Filter = (typeof STAGES)[number] | "Live" | "all";
const STAGE_NOTE: Record<(typeof STAGES)[number], string> = {
  "On the sales call": "Before you hang up",
  "On the onboarding call": "Owner shares their screen",
  "Atlas builds": "We finish the app",
  "First 30 days": "Make it stick",
};

export function OnboardingBoard({ demo = false, paymentLink, checkout = false, medOrigin }: { demo?: boolean; paymentLink: string | null; checkout?: boolean; medOrigin: string }) {
  const api = useMemo(() => (demo ? demoApi() : liveApi()), [demo]);
  const [home, setHome] = useState<OnbHome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [modal, setModal] = useState<null | "add" | "book" | "invite" | "pay">(null);
  const [toast, setToast] = useState<string | null>(null);
  const say = useCallback((t: string) => { setToast(t); setTimeout(() => setToast((x) => (x === t ? null : x)), 3200); }, []);

  const load = useCallback(() => api.home().then((h) => { setHome(h); setError(null); }).catch((e: Error) => setError(e.message)), [api]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => (home?.clinics ?? []).filter((c) => c.is_client).map((c) => {
    const st = progress(c);
    return { c, st, stage: stageOf(st), done: st.filter((s) => s.done).length };
  }), [home]);
  const counts = useMemo(() => {
    const m: Record<string, number> = { Live: 0 };
    for (const s of STAGES) m[s] = 0;
    for (const r of rows) m[r.stage] = (m[r.stage] ?? 0) + 1;
    return m;
  }, [rows]);
  const order = (s: string) => (s === "Live" ? 9 : STAGES.indexOf(s as (typeof STAGES)[number]));
  const list = rows
    .filter((r) => (filter === "all" ? r.stage !== "Live" : r.stage === filter))
    .sort((a, b) => order(a.stage) - order(b.stage) || daysSince(b.c.added_at) - daysSince(a.c.added_at));
  const current = rows.find((r) => r.c.id === sel) ?? list[0] ?? null;
  // Pin the clinic on screen, so it stays open when a booking or tick moves it in the list.
  useEffect(() => { if (current && current.c.id !== sel) setSel(current.c.id); }, [current, sel]);

  if (error) return <Page><p className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">Couldn&apos;t load onboarding: {error}</p></Page>;

  return (
    <Page>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Onboarding</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Every new client from paid to live. Most steps tick themselves from Stripe, the desk and the app. Each step says how to do it. Once a clinic is set up, day-to-day talk happens in the Atlas Team app.</p>
        </div>
        <button onClick={() => setModal("add")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"><Plus className="h-4 w-4" />Add client</button>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {[...STAGES, "Live" as const].map((s, i) => {
          const active = filter === s;
          return (
            <button key={s} onClick={() => setFilter(active ? "all" : s)} aria-pressed={active}
              className={cn("rounded-2xl border p-3.5 text-left transition", active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white hover:border-slate-300")}>
              <span className={cn("text-[11px] font-semibold uppercase tracking-wide", active ? "text-white/60" : "text-slate-400")}>{s === "Live" ? "Done" : `Step ${i + 1}`}</span>
              <span className="mt-0.5 flex items-baseline gap-2"><b className="text-2xl font-semibold tabular-nums">{counts[s] ?? 0}</b><span className={cn("truncate text-sm font-medium", active ? "text-white" : "text-slate-700")}>{s}</span></span>
            </button>
          );
        })}
      </div>

      {!home ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[340px_1fr]"><div className="h-80 animate-pulse rounded-2xl bg-white" /><div className="h-[520px] animate-pulse rounded-2xl bg-white" /></div>
      ) : !rows.length ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="font-semibold text-slate-900">No clients onboarding</p>
          <p className="mt-1 text-sm text-slate-600">Clinics land here on their own when their Atlas subscription starts, or add one now.</p>
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[340px_1fr]">
          <ul className="space-y-2">
            {!list.length && <li className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Nobody here.</li>}
            {list.map(({ c, st, stage, done }) => {
              const on = current?.c.id === c.id, nx = nextStep(st);
              return (
                <li key={c.id}>
                  <button onClick={() => setSel(c.id)} aria-current={on ? "true" : undefined}
                    className={cn("w-full rounded-2xl border bg-white p-4 text-left transition", on ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-300")}>
                    <span className="flex items-center gap-3">
                      <ClinicIcon c={c} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{c.name}</span>
                        <span className="block truncate text-xs text-slate-500">Day {daysSince(c.added_at)} · {stage}</span>
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-slate-500">{done}/{st.length}</span>
                    </span>
                    <Progress value={done / st.length} />
                    <span className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                      {nx?.key === "kickoff" ? <span className="font-semibold text-amber-700">Call not booked</span> : c.kickoff_at && new Date(c.kickoff_at) > new Date() ? <span>Call {fmtWhen(c.kickoff_at)}</span> : <span className="truncate">Next: {nx?.title ?? "Live"}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {current && (
            <Detail key={current.c.id} api={api} me={home.me} c={current.c} st={current.st} stage={current.stage}
              medOrigin={medOrigin} paymentLink={paymentLink} checkout={checkout} demo={demo} say={say} reload={load} open={setModal}
              onRemoved={() => { setSel(null); load(); }} />
          )}
        </div>
      )}

      {modal === "add" && <AddModal api={api} onClose={() => setModal(null)} onAdded={(id) => { setModal(null); setSel(id); setFilter("all"); load(); say("Added. Their checklist is ready."); }} />}
      {modal === "book" && current && <BookModal api={api} c={current.c} onClose={() => setModal(null)} onBooked={(m) => { setModal(null); load(); say(m); }} />}
      {modal === "invite" && current && <InviteModal api={api} c={current.c} onClose={() => setModal(null)} />}
      {modal === "pay" && current && <LinkModal kind="pay" api={api} c={current.c} onClose={() => setModal(null)} />}
      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg">{toast}</div>}
    </Page>
  );
}

function Detail({ api, me, c, st, stage, medOrigin, paymentLink, checkout, demo, say, reload, open, onRemoved }: {
  api: OnbApi; me: string; c: OnbClinic; st: StepState[]; stage: string; medOrigin: string; paymentLink: string | null; checkout: boolean; demo: boolean;
  say: (t: string) => void; reload: () => Promise<void> | void; open: (m: "book" | "invite" | "pay") => void; onRemoved: () => void;
}) {
  const nx = nextStep(st);
  const [openKeys, setOpenKeys] = useState<Set<StepKey>>(() => new Set(nx ? [nx.key] : []));
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const links = {
    desk: `${medOrigin}/${c.slug}/desk`,
    app: `${medOrigin}/${c.slug}`,
    chat: `${medOrigin}/team/c/${c.slug}`,
  };
  async function run(key: string, f: () => Promise<void>) { setBusy(key); try { await f(); await reload(); } catch (e) { say((e as Error).message); } finally { setBusy(null); } }
  const toggleOpen = (k: StepKey) => setOpenKeys((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  function ActionBtn({ a }: { a: StepAction }) {
    const cls = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50";
    if (a === "payment_link" && checkout) return <button className={cls} onClick={() => open("pay")}><Link2 className="h-3.5 w-3.5" />Make payment link</button>;
    if (a === "payment_link") return paymentLink
      ? <button className={cls} onClick={() => { navigator.clipboard?.writeText(paymentLink); say("Payment link copied."); }}><Copy className="h-3.5 w-3.5" />Copy payment link</button>
      : <a className={cls} href="https://dashboard.stripe.com/payment-links" target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />Stripe payment links</a>;
    if (a === "book_call") return <button className={cls} onClick={() => open("book")}><CalendarPlus className="h-3.5 w-3.5" />{c.kickoff_at ? "Change time" : "Book for them"}</button>;
    if (a === "invite_owner") return <button className={cls} onClick={() => open("invite")}><Link2 className="h-3.5 w-3.5" />Owner invite link</button>;
    const map = { open_desk: [links.desk, "Their desk", Store], open_chat: [links.chat, "Open chat", MessageCircle], open_app: [links.app, "Their app", Smartphone] } as const;
    const [href, label, Ic] = map[a];
    return <a className={cls} href={href} target="_blank" rel="noreferrer"><Ic className="h-3.5 w-3.5" />{label}</a>;
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center gap-4">
          <ClinicIcon c={c} size={52} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold text-slate-900">{c.name}</h2>
            <p className="text-sm text-slate-500">Day {daysSince(c.added_at)} · {stage} · Lead: <span className="font-medium text-slate-700">{c.lead_name ?? "nobody yet"}</span>
              {c.lead_user_id !== me && <button onClick={() => run("lead", () => api.setLead(c.id, me))} className="ml-2 font-semibold text-slate-900 underline-offset-2 hover:underline">{busy === "lead" ? "…" : "Make me lead"}</button>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[[links.chat, "Chat", MessageCircle], [links.desk, "Desk", Store], [links.app, "App", Smartphone]].map(([h, l, Ic]) => {
              const I = Ic as typeof Store;
              return <a key={l as string} href={h as string} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><I className="h-4 w-4" />{l as string}</a>;
            })}
            {!demo && <Link href={`/agency/businesses/${c.id}`} className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Business</Link>}
          </div>
        </div>
        <Progress value={st.filter((s) => s.done).length / st.length} big />
      </div>

      <div className={cn("flex flex-wrap items-center gap-4 rounded-2xl border p-5", c.kickoff_at ? "border-slate-200 bg-white" : "border-amber-200 bg-amber-50")}>
        <span className={cn("grid h-11 w-11 place-items-center rounded-xl", c.kickoff_at ? "bg-slate-100 text-slate-700" : "bg-amber-100 text-amber-800")}><CalendarPlus className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{c.kickoff_at ? `Onboarding call · ${fmtWhen(c.kickoff_at, true)}` : "Onboarding call not booked"}</p>
          <p className="text-sm text-slate-600">{c.kickoff_at ? "45 minutes. They share their screen: account, Stripe payouts, treatments, team." : "Book it for them while they're still on the sales call. No link to send."}</p>
        </div>
        <button onClick={() => open("book")} className={cn("h-10 rounded-xl px-4 text-sm font-semibold", c.kickoff_at ? "border border-slate-200 text-slate-700 hover:bg-slate-50" : "bg-slate-900 text-white hover:bg-slate-800")}>{c.kickoff_at ? "Change time" : "Book for them"}</button>
      </div>

      {STAGES.map((sg) => {
        const items = st.filter((s) => s.stage === sg);
        const doneN = items.filter((s) => s.done).length;
        return (
          <div key={sg} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3">
              <h3 className="font-semibold text-slate-900">{sg}</h3>
              <span className="text-xs text-slate-500">{STAGE_NOTE[sg]}</span>
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", doneN === items.length ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600")}>{doneN}/{items.length}</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {items.map((s) => {
                const locked = s.done && !s.byHand;
                const isNext = nx?.key === s.key, expanded = openKeys.has(s.key);
                return (
                  <li key={s.key} className={cn(isNext && "bg-slate-50/70")}>
                    <div className="flex items-center gap-3 px-5 py-3">
                      <button disabled={locked || busy === s.key} onClick={() => run(s.key, () => api.setStep(c.id, s.key, !s.byHand))}
                        aria-label={s.done ? `${s.title}: done` : `Mark ${s.title} done`} title={locked ? `Done in ${s.auto}` : s.byHand ? "Untick" : "Tick by hand"}
                        className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full transition", s.done ? "bg-emerald-600 text-white" : isNext ? "ring-2 ring-slate-900 hover:bg-slate-100" : "ring-[1.5px] ring-slate-300 hover:bg-slate-100", locked && "cursor-default")}>
                        {s.done && <Check className="h-4 w-4" strokeWidth={3} />}
                      </button>
                      <button onClick={() => toggleOpen(s.key)} className="min-w-0 flex-1 text-left" aria-expanded={expanded}>
                        <span className={cn("block text-sm", s.done ? "text-slate-500" : "font-semibold text-slate-900")}>{s.title}{isNext && <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Next</span>}</span>
                        <span className="block text-xs text-slate-500">{s.done ? (s.byHand ? `Ticked by Atlas ${fmtAgo(s.at)}` : `Done · from ${s.auto}`) : s.auto ? `Ticks itself from ${s.auto}` : "Tick it when done"}</span>
                      </button>
                      {s.action && !s.done && <ActionBtn a={s.action} />}
                      <button onClick={() => toggleOpen(s.key)} aria-label={expanded ? "Hide how" : "Show how"} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                        <ChevronDown className={cn("h-4 w-4 transition", expanded && "rotate-180")} />
                      </button>
                    </div>
                    {expanded && (
                      <div className="px-5 pb-4 pl-[60px]">
                        <ol className="list-decimal space-y-1 pl-4 text-sm text-slate-700 marker:text-slate-400">{s.how.map((h) => <li key={h}>{h}</li>)}</ol>
                        {s.key === "signed_in" && (
                          <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800"><ShieldCheck className="mt-px h-4 w-4 shrink-0" />No shared passwords: the invite link works once, expires, and the owner picks their own password. If they forget it, they reset it from the sign-in page.</p>
                        )}
                        {s.action && s.done && <div className="mt-3"><ActionBtn a={s.action} /></div>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      <div className="pt-1 text-center">
        {confirm ? (
          <span className="inline-flex flex-wrap items-center justify-center gap-2 text-sm text-slate-600">Take {c.name} off this list? Their chat and app stay.
            <button onClick={() => setConfirm(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700">Keep</button>
            <button onClick={() => run("archive", async () => { await api.archive(c.id); onRemoved(); })} className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white">Remove</button>
          </span>
        ) : <button onClick={() => setConfirm(true)} className="text-sm font-medium text-slate-500 hover:text-slate-800">Remove from onboarding</button>}
      </div>
    </section>
  );
}

// ── modals ───────────────────────────────────────────────────────────────────

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className={cn("max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="mb-4 flex items-center"><h2 className="flex-1 text-lg font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100"><X className="h-4 w-4" /></button></div>
        {children}
      </div>
    </div>
  );
}
const field = "h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200";

function AddModal({ api, onClose, onAdded }: { api: OnbApi; onClose: () => void; onAdded: (id: string) => void }) {
  const [list, setList] = useState<Addable[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { api.addable().then(setList).catch(() => setList([])); }, [api]);
  const shown = (list ?? []).filter((a) => !q || a.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Add a client" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Pick the med spa. It gets this checklist and a group chat in the Atlas Team app, with you as lead. Not listed? Create the business under My Apps first.</p>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search med spas" className={field} />
      <ul className="mt-3 max-h-80 overflow-y-auto">
        {list === null && <li className="py-6 text-center text-sm text-slate-500">Loading…</li>}
        {list && !shown.length && <li className="py-6 text-center text-sm text-slate-500">No med spa to add.</li>}
        {shown.map((a) => (
          <li key={a.id} className="flex items-center gap-3 border-t border-slate-100 py-2.5 first:border-0">
            <ClinicIcon c={a} size={34} /><span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{a.name}</span>
            <button disabled={!!busy} onClick={async () => { setBusy(a.id); try { await api.addClient(a.id); onAdded(a.id); } catch { setBusy(null); } }}
              className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-50">{busy === a.id ? "Adding…" : "Add"}</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function BookModal({ api, c, onClose, onBooked }: { api: OnbApi; c: OnbClinic; onClose: () => void; onBooked: (msg: string) => void }) {
  const [data, setData] = useState<SlotsReply | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [byHand, setByHand] = useState(false);
  const [handTime, setHandTime] = useState("");
  const [who, setWho] = useState({ name: "", email: "", phone: "", notes: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.slots(c.id).then((d) => {
      setData(d);
      if (d.contact) setWho((w) => ({ ...w, name: w.name || d.contact!.name, email: w.email || d.contact!.email, phone: w.phone || d.contact!.phone }));
      setDay(d.slots[0] ? dayOf(d.slots[0], d.tz) : null);
    }).catch((e: Error) => setErr(e.message));
  }, [api, c.id]);

  const byDay = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of data?.slots ?? []) { const k = dayOf(s, data!.tz); m.set(k, [...(m.get(k) ?? []), s]); }
    return m;
  }, [data]);

  const start = byHand ? (handTime ? new Date(handTime).toISOString() : null) : slot;
  async function book() {
    if (!start) return setErr("Pick a time.");
    setBusy(true); setErr(null);
    const r = await api.book({ business_id: c.id, start, ...who, any_time: byHand });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    onBooked(r.calendar ? `Booked. ${who.name.split(" ")[0] || "The owner"} gets the calendar invite${r.meetUrl ? " with a Meet link" : ""}.` : "Time saved. Google Calendar isn't connected, so send them the invite yourself.");
  }

  return (
    <Modal title={`Book the onboarding call · ${c.name}`} onClose={onClose} wide>
      <p className="-mt-2 mb-4 text-sm text-slate-600">Fill this in with them on the sales call. They get the invite by email; nothing for them to click through.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold text-slate-600">Owner name<input className={cn(field, "mt-1")} value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
        <label className="text-xs font-semibold text-slate-600">Email<input type="email" className={cn(field, "mt-1")} value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} /></label>
        <label className="text-xs font-semibold text-slate-600">Mobile<input type="tel" className={cn(field, "mt-1")} value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label>
      </div>

      <div className="mt-5 flex items-center">
        <p className="flex-1 text-sm font-semibold text-slate-900">{byHand ? "Type the time" : `Pick a time${data ? ` · ${tzName(data.tz)}` : ""}`}</p>
        <button onClick={() => setByHand((b) => !b)} className="text-xs font-semibold text-slate-600 underline-offset-2 hover:underline">{byHand ? "Show open times" : "Type a time instead"}</button>
      </div>
      {byHand ? (
        <input type="datetime-local" value={handTime} onChange={(e) => setHandTime(e.target.value)} className={cn(field, "mt-2 max-w-xs")} aria-label="Call time" />
      ) : !data ? (
        <div className="mt-2 h-32 animate-pulse rounded-xl bg-slate-100" />
      ) : !data.slots.length ? (
        <p className="mt-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No open times in the next two weeks. Type a time instead.</p>
      ) : (
        <>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {[...byDay.keys()].map((k) => (
              <button key={k} onClick={() => { setDay(k); setSlot(null); }} aria-pressed={day === k}
                className={cn("shrink-0 rounded-xl border px-3 py-2 text-center text-xs font-semibold", day === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
                {k.split("|")[1]}<span className={cn("block text-[11px] font-medium", day === k ? "text-white/70" : "text-slate-500")}>{byDay.get(k)!.length} open</span>
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {(day ? byDay.get(day) ?? [] : []).map((s) => (
              <button key={s} onClick={() => setSlot(s)} aria-pressed={slot === s}
                className={cn("h-9 rounded-lg border text-sm font-semibold tabular-nums", slot === s ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:border-slate-400")}>
                {new Date(s).toLocaleTimeString("en-US", { timeZone: data.tz, hour: "numeric", minute: "2-digit" })}
              </button>
            ))}
          </div>
        </>
      )}

      <label className="mt-4 block text-xs font-semibold text-slate-600">Notes for the call (optional)<textarea rows={2} className={cn(field, "mt-1 h-auto py-2")} value={who.notes} onChange={(e) => setWho({ ...who, notes: e.target.value })} placeholder="e.g. Uses Boulevard; wants the birthday gift on" /></label>

      {data && <p className={cn("mt-3 text-xs", data.live ? "text-slate-500" : "text-amber-700")}>{data.live ? `${data.minutes} minutes, with a Google Meet link. Busy times on the Atlas calendar are already hidden.` : "Google Calendar isn't connected yet: the time is saved here, but send the calendar invite yourself."}</p>}
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancel</button>
        <button onClick={book} disabled={busy || !start} className="h-10 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Booking…" : start ? `Book ${fmtWhen(start)}` : "Book call"}</button>
      </div>
    </Modal>
  );
}

function InviteModal({ api, c, onClose }: { api: OnbApi; c: OnbClinic; onClose: () => void }) {
  return <LinkModal kind="invite" api={api} c={c} onClose={onClose} />;
}

const LINK_COPY = {
  invite: {
    title: "Owner invite link",
    intro: "On the onboarding call, send this to the owner. They open it, choose their own password and get manager access to their clinic.",
    button: "Make invite link",
    after: (email: string) => `Send it by text or email, not in a group chat. Only ${email} can use it, and it expires.`,
  },
  pay: {
    title: "Payment link",
    intro: "On the sales call, text or email this to the owner. It's made for this clinic, so when they pay, \"Payment received\" ticks itself and the clinic joins the Atlas Team app.",
    button: "Make payment link",
    after: () => "Card details go straight to Stripe. The link works for 24 hours; make a fresh one if it runs out.",
  },
} as const;

function LinkModal({ kind, api, c, onClose }: { kind: "invite" | "pay"; api: OnbApi; c: OnbClinic; onClose: () => void }) {
  const t = LINK_COPY[kind];
  const [email, setEmail] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.slots(c.id).then((d) => setEmail((e) => e || d.contact?.email || "")).catch(() => null); }, [api, c.id]);
  async function make() {
    setBusy(true); setErr(null);
    const r = kind === "invite" ? await api.invite(c.id, email.trim()) : await api.checkout(c.id, email.trim());
    setBusy(false);
    if ("url" in r) setUrl(r.url); else setErr(r.error);
  }
  return (
    <Modal title={`${t.title} · ${c.name}`} onClose={onClose}>
      <p className="text-sm text-slate-600">{t.intro}</p>
      {!url ? (
        <>
          <label className="mt-4 block text-xs font-semibold text-slate-600">Owner&apos;s email<input type="email" autoFocus className={cn(field, "mt-1")} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
          <button onClick={make} disabled={busy || (kind === "invite" && !email.includes("@"))} className="mt-4 h-10 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Making…" : t.button}</button>
        </>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 pl-3">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">{url}</span>
            <button onClick={() => navigator.clipboard?.writeText(url)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white"><Copy className="h-3.5 w-3.5" />Copy</button>
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs text-slate-500"><ShieldCheck className="mt-px h-4 w-4 shrink-0 text-emerald-600" />{t.after(email)}</p>
        </>
      )}
    </Modal>
  );
}

// ── bits ─────────────────────────────────────────────────────────────────────

function Page({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-7xl p-6 lg:p-8">{children}</div>;
}
function Progress({ value, big }: { value: number; big?: boolean }) {
  return <span className={cn("mt-3 block overflow-hidden rounded-full bg-slate-100", big ? "h-2" : "h-1.5")}><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${Math.round(value * 100)}%` }} /></span>;
}
function ClinicIcon({ c, size = 40 }: { c: { name: string; icon_url: string | null }; size?: number }) {
  const s = { width: size, height: size };
  // eslint-disable-next-line @next/next/no-img-element
  if (c.icon_url) return <img src={c.icon_url} alt="" style={s} className="shrink-0 rounded-xl object-cover ring-1 ring-slate-200" />;
  const ini = c.name.split(" ").filter((w) => /\w/.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span style={s} className="grid shrink-0 place-items-center rounded-xl bg-[#EDE6DF] text-sm font-semibold text-[#6B5B4E]">{ini}</span>;
}
function fmtWhen(iso: string, long = false) {
  return new Date(iso).toLocaleString("en-US", { weekday: long ? "long" : "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
function fmtAgo(iso: string | null) {
  const d = daysSince(iso); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}
/** "YYYY-MM-DD|Tue, Dec 16" in the calendar's zone, so slots group by its days. */
function dayOf(iso: string, tz: string) {
  const d = new Date(iso);
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return `${key}|${d.toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" })}`;
}
function tzName(tz: string) {
  try { return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "long" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? tz; } catch { return tz; }
}

