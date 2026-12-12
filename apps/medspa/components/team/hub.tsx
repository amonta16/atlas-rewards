"use client";
/**
 * CP-294 · Atlas Team hub screens (phone first). Soft med spa look: near-white page, white
 * cards, ink buttons, sage for done, warm sand for "waiting", rose for "at risk".
 *
 *  HubHome    Atlas: Chats / Clinics / Launches tabs. Clinic staff: their clinic(s).
 *  HubClinic  one clinic: group chat (Atlas can add internal notes) + launch checklist.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { IcBack, IcChat, IcCheck, IcClose, IcLock, IcOut, IcPeople, IcPlus, IcSearch, IcSpark } from "../icons";
import {
  ago, demoHubApi, health, healthTone, isLive, liveHubApi, looksLikePassword, nextStep, progress, stageOf, STAGES, waitingOnAtlas,
  type Addable, type HubApi, type HubClinic, type HubHome, type HubMsg, type StepState,
} from "@/lib/team-hub";

export type HubMode = { demo: false } | { demo: true; asClinic: boolean };

function useApi(mode: HubMode): HubApi {
  return useMemo(() => (mode.demo ? demoHubApi(mode.asClinic) : liveHubApi()), [mode.demo, mode.demo && mode.asClinic]); // eslint-disable-line react-hooks/exhaustive-deps
}
const base = (m: HubMode) => (m.demo ? "/team/demo" : "/team");
const asQ = (m: HubMode) => (m.demo && m.asClinic ? "?as=clinic" : "");
const clinicHref = (m: HubMode, c: HubClinic) => (m.demo ? `/team/demo/c/${c.id}${asQ(m)}` : `/team/c/${c.slug}`);

const TONE = {
  good: "bg-[#E7F1EA] text-[#3F7457]",
  watch: "bg-[#F6EEDD] text-[#8A6417]",
  risk: "bg-[#F7E5E1] text-[#A24A3B]",
} as const;
const card = "rounded-[22px] bg-white shadow-soft";

function Icon({ c, size = 44 }: { c: { name: string; icon_url: string | null }; size?: number }) {
  const s = { width: size, height: size };
  // eslint-disable-next-line @next/next/no-img-element
  if (c.icon_url) return <img src={c.icon_url} alt="" style={s} className="shrink-0 rounded-[13px] object-cover ring-1 ring-line" />;
  const ini = c.name.split(" ").filter((w) => /\w/.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span style={s} className="grid shrink-0 place-items-center rounded-[13px] bg-[#EDE6DF] text-[14px] font-semibold text-[#6B5B4E]">{ini}</span>;
}

function Bar({ value, tone = "bg-ink" }: { value: number; tone?: string }) {
  return <span className="block h-[6px] overflow-hidden rounded-full bg-[#ECEDEF]"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.round(value * 100)}%` }} /></span>;
}

function Badge({ n, light = false }: { n: number; light?: boolean }) {
  if (!n) return null;
  return <span className={`grid h-[20px] min-w-[20px] place-items-center rounded-full px-1.5 text-[11.5px] font-semibold ${light ? "bg-white text-ink" : "bg-ink text-white"}`}>{n > 99 ? "99+" : n}</span>;
}

function useHome(api: HubApi) {
  const [home, setHome] = useState<HubHome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.home().then((h) => { setHome(h); setError(null); }).catch((e: Error) => setError(e.message)), [api]);
  useEffect(() => {
    load();
    const off = api.subscribe(() => load());
    const vis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { off(); document.removeEventListener("visibilitychange", vis); };
  }, [api, load]);
  return { home, setHome, error, load };
}

function DemoNote({ mode }: { mode: HubMode }) {
  if (!mode.demo) return null;
  return (
    <div className="mx-auto mb-3 flex w-fit items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] text-sub shadow-soft">
      Demo with sample clinics ·
      <Link href={mode.asClinic ? "/team/demo" : "/team/demo?as=clinic"} className="font-semibold text-ink">{mode.asClinic ? "See Atlas's side" : "See the clinic's side"}</Link>
    </div>
  );
}

/* ────────────────────────────────────────── HOME ────────────────────────────────────────── */
type Tab = "chats" | "clinics" | "launches";

export function HubHome({ mode, initialTab = "chats" }: { mode: HubMode; initialTab?: Tab }) {
  const api = useApi(mode);
  const { home, error, load } = useHome(api);
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [adding, setAdding] = useState(false);
  const setTab = (t: Tab) => {
    setTabState(t);
    const u = new URL(window.location.href); u.searchParams.set("tab", t); window.history.replaceState(null, "", u);
    window.scrollTo({ top: 0 });
  };

  if (error) return <Shell><p className={`${card} p-6 text-center text-[14.5px] text-sub`}>Couldn&apos;t load the hub. {error}</p></Shell>;
  if (!home) return <Shell><div className="space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className={`${card} h-[76px] animate-pulse`} />)}</div></Shell>;

  if (!home.atlas) return <ClinicHome mode={mode} home={home} />;

  const unread = home.clinics.reduce((n, c) => n + c.unread, 0);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="min-h-[100dvh] bg-[#F4F5F7] pb-[calc(env(safe-area-inset-bottom)+88px)] pt-[calc(env(safe-area-inset-top)+20px)]">
      <div className="mx-auto w-full max-w-[520px] px-4">
        <DemoNote mode={mode} />
        <header className="mb-4 flex items-end gap-3 px-1">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] text-sub">{hello}, {home.name.split(" ")[0]}</p>
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em]">{tab === "chats" ? "Chats" : tab === "clinics" ? "Clinics" : "Launches"}</h1>
          </div>
          {tab === "clinics" && (
            <button onClick={() => setAdding(true)} className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-semibold text-white"><IcPlus className="h-4 w-4" strokeWidth={2.2} />Add</button>
          )}
          {!mode.demo && tab !== "clinics" && (
            <a href="/auth/signout?next=/team" className="grid h-10 w-10 place-items-center rounded-full bg-white text-sub shadow-soft" aria-label="Sign out"><IcOut className="h-[18px] w-[18px]" /></a>
          )}
        </header>

        {tab === "chats" && <Chats mode={mode} clinics={home.clinics} />}
        {tab === "clinics" && <Clinics mode={mode} clinics={home.clinics} />}
        {tab === "launches" && <Launches mode={mode} clinics={home.clinics} />}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur" aria-label="Hub">
        <div className="mx-auto grid max-w-[520px] grid-cols-3">
          {([["chats", "Chats", IcChat, unread], ["clinics", "Clinics", IcPeople, 0], ["launches", "Launches", IcSpark, 0]] as const).map(([k, label, Ic, n]) => (
            <button key={k} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
              className={`relative flex h-[60px] flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold ${tab === k ? "text-ink" : "text-faint"}`}>
              <Ic className="h-[23px] w-[23px]" strokeWidth={tab === k ? 2 : 1.7} />{label}
              {n > 0 && <span className="absolute left-1/2 top-2 ml-2"><Badge n={n} /></span>}
            </button>
          ))}
        </div>
      </nav>

      {adding && <AddSheet api={api} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); load(); }} />}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-[100dvh] bg-[#F4F5F7] px-4 pt-[calc(env(safe-area-inset-top)+28px)]"><div className="mx-auto max-w-[520px]">{children}</div></div>;
}

function Empty({ title, body }: { title: string; body: string }) {
  return <div className={`${card} px-6 py-9 text-center`}><p className="text-[16px] font-semibold">{title}</p><p className="mt-1 text-[14px] text-sub">{body}</p></div>;
}

function Chats({ mode, clinics }: { mode: HubMode; clinics: HubClinic[] }) {
  const [q, setQ] = useState("");
  const list = clinics
    .filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.last_at ?? "").localeCompare(a.last_at ?? ""));
  const waiting = clinics.filter(waitingOnAtlas).length;
  if (!clinics.length) return <Empty title="No clinics yet" body="Add a clinic under Clinics and its group chat shows up here." />;
  return (
    <>
      <label className="relative mb-3 block">
        <IcSearch className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" className="h-12 w-full rounded-[16px] bg-white pl-11 pr-4 text-[16px] shadow-soft placeholder:text-faint" />
      </label>
      {waiting > 0 && <p className="mb-2 px-1 text-[13px] font-medium text-[#8A6417]">{waiting} clinic{waiting === 1 ? " is" : "s are"} waiting on a reply</p>}
      <ul className={`${card} overflow-hidden`}>
        {list.map((c, i) => {
          const w = waitingOnAtlas(c);
          const who = c.last_kind === "note" ? "Note: " : c.last_from_atlas ? `${c.last_author?.split(" ")[0] ?? "Atlas"}: ` : c.last_author ? `${c.last_author.split(" ")[0]}: ` : "";
          return (
            <li key={c.id} className={i ? "border-t border-line" : ""}>
              <Link href={clinicHref(mode, c)} className="flex items-center gap-3 px-4 py-3.5 active:bg-page">
                <Icon c={c} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2"><span className={`truncate text-[15.5px] ${c.unread ? "font-bold" : "font-semibold"}`}>{c.name}</span><span className="ml-auto shrink-0 text-[12px] text-faint">{ago(c.last_at)}</span></span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={`line-clamp-1 flex-1 text-[13.5px] ${c.unread ? "text-ink" : "text-sub"}`}>{c.last_body ? who + c.last_body : "No messages yet. Say hi!"}</span>
                    {w && !c.unread && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${TONE.watch}`}>Reply</span>}
                    <Badge n={c.unread} />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Clinics({ mode, clinics }: { mode: HubMode; clinics: HubClinic[] }) {
  const rows = clinics.filter((c) => c.is_client).map((c) => { const st = progress(c); return { c, st, stage: stageOf(st), h: health(c) }; });
  const risk = rows.filter((r) => isLive(r.stage) && healthTone(r.h.score) === "risk").length;
  const launching = rows.filter((r) => r.stage !== "Active").length;
  const reply = clinics.filter(waitingOnAtlas).length;
  if (!rows.length) return <Empty title="No clients yet" body="Tap Add to bring in a clinic. Clinics also show up here on their own when their Atlas subscription starts." />;
  // Live clinics first, weakest health on top; then launches, furthest behind on top.
  const rank = (r: (typeof rows)[number]) => (isLive(r.stage) ? r.h.score : 1000 + r.st.filter((s) => s.done).length);
  rows.sort((a, b) => rank(a) - rank(b));
  return (
    <>
      <div className="mb-4 grid grid-cols-3 gap-2.5">
        {[["Need a reply", reply, reply ? TONE.watch : ""], ["At risk", risk, risk ? TONE.risk : ""], ["Launching", launching, ""]].map(([l, n, t]) => (
          <div key={l as string} className={`${card} px-3.5 py-3 ${t}`}><b className="block text-[24px] font-semibold leading-none tracking-[-0.02em]">{n as number}</b><span className="mt-1 block text-[12.5px] opacity-80">{l as string}</span></div>
        ))}
      </div>
      <ul className="space-y-2.5">
        {rows.map(({ c, st, stage, h }) => {
          const live = isLive(stage), tone = healthTone(h.score), done = st.filter((s) => s.done).length;
          const flags = live ? (tone !== "good" ? h.notes.slice(0, 2) : []) : waitingOnAtlas(c) ? ["Waiting on our reply"] : [];
          return (
            <li key={c.id}>
              <Link href={clinicHref(mode, c)} className={`${card} block px-4 py-3.5 active:scale-[.99]`}>
                <span className="flex items-center gap-3">
                  <Icon c={c} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15.5px] font-semibold">{c.name}</span>
                    <span className="block text-[12.5px] text-sub">{stage}{c.lead_name ? ` · ${c.lead_name.split(" ")[0]}` : ""}</span>
                  </span>
                  {live && <span className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${TONE[tone]}`} aria-label={`Health ${h.score}`}>{h.score}</span>}
                </span>
                {stage !== "Active" && <span className="mt-3 flex items-center gap-2.5"><span className="flex-1"><Bar value={done / st.length} /></span><span className="text-[12px] text-sub">{done}/{st.length}</span></span>}
                {flags.length > 0 && <span className={`mt-2 block text-[12.5px] ${live ? "text-[#A24A3B]" : "text-[#8A6417]"}`}>{flags.join(" · ")}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Launches({ mode, clinics }: { mode: HubMode; clinics: HubClinic[] }) {
  const rows = clinics.filter((c) => c.is_client).map((c) => { const st = progress(c); return { c, st, stage: stageOf(st), next: nextStep(st) }; });
  const groups = STAGES.filter((s) => s !== "Active").map((s) => ({ s, items: rows.filter((r) => r.stage === s) })).filter((g) => g.items.length);
  const live = rows.filter((r) => r.stage === "Active").length;
  if (!groups.length) return <Empty title="Nobody is launching" body={`${live} clinic${live === 1 ? " is" : "s are"} fully live.`} />;
  return (
    <div className="space-y-5">
      <p className="px-1 text-[13.5px] text-sub">Clinics move along on their own as steps get done in Stripe, the desk and the app.</p>
      {groups.map(({ s, items }) => (
        <section key={s}>
          <h2 className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-sub">{s}<span className="rounded-full bg-white px-2 py-0.5 text-[11.5px] shadow-soft">{items.length}</span></h2>
          <ul className={`${card} overflow-hidden`}>
            {items.map(({ c, st, next }, i) => {
              const since = c.added_at ? Math.floor((Date.now() - new Date(c.added_at).getTime()) / 86_400_000) : 0;
              return (
                <li key={c.id} className={i ? "border-t border-line" : ""}>
                  <Link href={`${clinicHref(mode, c)}${mode.demo && mode.asClinic ? "&" : "?"}tab=launch`} className="flex items-center gap-3 px-4 py-3.5 active:bg-page">
                    <Icon c={c} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{c.name}</span>
                      <span className="block truncate text-[13px] text-sub">Next: {next?.title ?? "done"}</span>
                    </span>
                    <span className="text-right text-[12px] text-faint">{st.filter((x) => x.done).length}/{st.length}<span className="block">day {since}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {live > 0 && <p className="px-1 text-[13px] text-sub">{live} more clinic{live === 1 ? " is" : "s are"} fully live.</p>}
    </div>
  );
}

function ClinicHome({ mode, home }: { mode: HubMode; home: HubHome }) {
  return (
    <div className="min-h-[100dvh] bg-[#F4F5F7] px-4 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+24px)]">
      <div className="mx-auto max-w-[520px]">
        <DemoNote mode={mode} />
        <p className="px-1 text-[13.5px] text-sub">Hi {home.name.split(" ")[0]}</p>
        <h1 className="mb-4 px-1 text-[28px] font-semibold tracking-[-0.03em]">Your clinic{home.clinics.length > 1 ? "s" : ""}</h1>
        {!home.clinics.length && <Empty title="No clinic yet" body="Ask your manager to add you under Front desk → Team, then open the app again." />}
        <ul className="space-y-3">
          {home.clinics.map((c) => {
            const st = progress(c), done = st.filter((s) => s.done).length, live = stageOf(st) === "Active";
            return (
              <li key={c.id} className={`${card} p-4`}>
                <div className="flex items-center gap-3"><Icon c={c} /><span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-semibold">{c.name}</span><span className="text-[13px] text-sub">{live ? "Live" : `Launch ${done} of ${st.length}`}</span></span></div>
                {!live && <div className="mt-3"><Bar value={done / st.length} tone="bg-[#5E8C74]" /></div>}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link href={clinicHref(mode, c)} className="flex h-12 items-center justify-center gap-2 rounded-[14px] bg-ink text-[14.5px] font-semibold text-white"><IcChat className="h-[18px] w-[18px]" />Chat{c.unread ? <Badge n={c.unread} light /> : null}</Link>
                  <a href={mode.demo ? "/demo/desk" : `/${c.slug}/desk`} className="flex h-12 items-center justify-center rounded-[14px] bg-[#EFEFF1] text-[14.5px] font-semibold">Front desk</a>
                </div>
              </li>
            );
          })}
        </ul>
        {!mode.demo && <a href="/auth/signout?next=/team" className="mx-auto mt-6 flex w-fit items-center gap-1.5 text-[13.5px] font-medium text-sub"><IcOut className="h-4 w-4" />Sign out</a>}
      </div>
    </div>
  );
}

function AddSheet({ api, onClose, onAdded }: { api: HubApi; onClose: () => void; onAdded: () => void }) {
  const [list, setList] = useState<Addable[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { api.addable().then(setList).catch(() => setList([])); }, [api]);
  const shown = (list ?? []).filter((a) => !q || a.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title="Add a clinic" onClose={onClose}>
      <p className="mb-3 text-[13.5px] text-sub">It gets a launch checklist and a group chat with you as its lead.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search med spas" className="mb-3 h-12 w-full rounded-[14px] bg-[#F4F5F7] px-4 text-[16px] placeholder:text-faint" />
      <ul className="max-h-[50dvh] overflow-y-auto">
        {list === null && <li className="py-6 text-center text-[14px] text-sub">Loading…</li>}
        {list && !shown.length && <li className="py-6 text-center text-[14px] text-sub">No med spa to add.</li>}
        {shown.map((a) => (
          <li key={a.id} className="flex items-center gap-3 border-t border-line py-3 first:border-0">
            <Icon c={a} size={38} /><span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{a.name}</span>
            <button disabled={!!busy} onClick={async () => { setBusy(a.id); await api.addClient(a.id).catch(() => null); onAdded(); }}
              className="h-10 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white disabled:opacity-50">{busy === a.id ? "Adding…" : "Add"}</button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(23,27,38,.35)] animate-fade" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] rounded-t-[26px] bg-white px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-3 animate-sheet">
        <span className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line" />
        <div className="mb-2 flex items-center"><h2 className="flex-1 text-[19px] font-semibold tracking-[-0.02em]">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-[#F4F5F7]"><IcClose className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────── CLINIC ───────────────────────────────────────── */
const QUICK = [
  { n: "Kickoff reminder", t: "Hi {first}, quick reminder about our kickoff call. Have your treatment menu and booking link handy and we'll set it all up together." },
  { n: "Add a teammate", t: "Hi {first}, to add someone from your team open Front desk → Team and enter their email. They get their own login and join this chat." },
  { n: "Day 7 check-in", t: "Hi {first}, one week in! How are patients finding the app? I have 10 minutes whenever suits you to look at the first numbers." },
  { n: "Payment link", t: "Hi {first}, your card didn't go through this month. I'll send a secure link to update it. Reply here with any questions." },
];

export function HubClinic({ mode, clinicId, initialTab = "chat" }: { mode: HubMode; clinicId: string; initialTab?: "chat" | "launch" }) {
  const api = useApi(mode);
  const { home, setHome, error, load } = useHome(api);
  const [tab, setTab] = useState<"chat" | "launch">(initialTab);
  const c = home?.clinics.find((x) => x.id === clinicId) ?? null;

  if (error) return <Shell><p className={`${card} p-6 text-center text-[14.5px] text-sub`}>Couldn&apos;t open this clinic. {error}</p></Shell>;
  if (!home) return <Shell><div className={`${card} h-[60dvh] animate-pulse`} /></Shell>;
  if (!c) return <Shell><Empty title="Not in your hub" body="This clinic isn't on your list. Atlas can add it from Clinics." /></Shell>;

  const st = progress(c), done = st.filter((s) => s.done).length;
  const backHref = `${base(mode)}${mode.demo && mode.asClinic ? "?as=clinic" : home.atlas ? "?tab=chats" : "?pick=1"}`;

  return (
    <div className="flex h-[100dvh] flex-col bg-[#F4F5F7]">
      <header className="z-10 shrink-0 border-b border-line bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-[520px] items-center gap-2.5 px-2 py-2">
          <Link href={backHref} aria-label="Back" className="grid h-11 w-11 place-items-center rounded-full active:bg-page"><IcBack className="h-6 w-6" /></Link>
          <Icon c={c} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold">{c.name}</span>
            <span className="block truncate text-[12.5px] text-sub">{home.atlas ? `${stageOf(st)} · ${done}/${st.length} launch steps` : "Your team + Atlas"}</span>
          </span>
          <a href={mode.demo ? "/demo/desk" : `/${c.slug}/desk`} className="flex h-9 items-center rounded-full bg-[#EFEFF1] px-3.5 text-[13px] font-semibold">Desk</a>
        </div>
        <div className="mx-auto max-w-[520px] px-4 pb-2.5">
          <div className="grid grid-cols-2 rounded-[13px] bg-[#EFEFF1] p-1" role="tablist">
            {(["chat", "launch"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`h-9 rounded-[10px] text-[14px] font-semibold ${tab === t ? "bg-white shadow-[0_1px_3px_rgba(23,27,38,.1)]" : "text-sub"}`}>
                {t === "chat" ? "Chat" : home.atlas ? "Launch" : "Your launch"}
              </button>
            ))}
          </div>
        </div>
      </header>
      {tab === "chat"
        ? <Chat api={api} home={home} c={c} onSent={load} />
        : <Launch api={api} home={home} c={c} st={st} mode={mode} refresh={load} setHome={setHome} />}
    </div>
  );
}

const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
};
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function Chat({ api, home, c, onSent }: { api: HubApi; home: HubHome; c: HubClinic; onSent: () => void }) {
  const [msgs, setMsgs] = useState<HubMsg[] | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(() => api.thread(c.id).then((m) => { setMsgs(m); api.markRead(c.id).catch(() => null); }).catch(() => setMsgs([])), [api, c.id]);
  useEffect(() => { load(); return api.subscribe((id) => { if (id === c.id) load(); }); }, [api, c.id, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 132)}px`; } }, [text]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim(); if (!body || busy) return;
    if (looksLikePassword(body)) { setHint("That looks like a password. Send a reset link instead; passwords never go in chat."); return; }
    setBusy(true); setHint(null);
    try { await api.send(c.id, body, note ? "note" : "chat"); setText(""); setNote(false); await load(); onSent(); }
    catch (err) { setHint((err as Error).message); }
    finally { setBusy(false); }
  }

  const first = (c.last_author && !c.last_from_atlas ? c.last_author : "there").split(" ")[0];
  let prevDay = "", prevWho = "";
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[520px] px-3 py-4">
          {msgs === null && <p className="py-10 text-center text-[14px] text-sub">Loading…</p>}
          {msgs?.length === 0 && (
            <div className="mx-auto mt-8 max-w-[300px] text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white shadow-soft"><IcChat className="h-6 w-6 text-sub" /></span>
              <p className="mt-3 text-[15px] font-semibold">Start the conversation</p>
              <p className="mt-1 text-[13.5px] text-sub">{home.atlas ? "Everyone on the clinic's team sees this chat. Notes stay with Atlas." : "Your whole team and Atlas are in this chat."}</p>
            </div>
          )}
          {msgs?.map((m) => {
            const day = dayLabel(m.created_at), showDay = day !== prevDay; prevDay = day;
            const who = `${m.kind}:${m.author_id}`, showWho = !m.mine && (who !== prevWho || showDay); prevWho = who;
            return (
              <div key={m.id}>
                {showDay && <p className="my-3 text-center text-[12px] font-medium text-faint">{day}</p>}
                {m.kind === "note" ? (
                  <div className="my-2 rounded-[16px] border border-dashed border-[#E3CF9E] bg-[#FBF5E6] px-3.5 py-2.5">
                    <p className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#8A6417]"><IcLock className="h-3.5 w-3.5" />Note · {m.author_name?.split(" ")[0]} · only Atlas sees this</p>
                    <p className="whitespace-pre-wrap text-[14.5px] leading-snug">{m.body}</p>
                  </div>
                ) : (
                  <div className={`mt-1 flex flex-col ${m.mine ? "items-end" : "items-start"}`}>
                    {showWho && <span className="mb-1 ml-3 mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-sub">{m.author_name?.split(" ")[0]}{m.from_atlas && !home.atlas && <span className="rounded-full bg-[#EDE6DF] px-1.5 py-px text-[10.5px] text-[#6B5B4E]">Atlas</span>}</span>}
                    <div className={`max-w-[82%] whitespace-pre-wrap break-words rounded-[20px] px-3.5 py-2 text-[15px] leading-snug ${m.mine ? "rounded-br-[6px] bg-ink text-white" : "rounded-bl-[6px] bg-white shadow-soft"}`}>{m.body}</div>
                    <span className={`mt-0.5 text-[11px] text-faint ${m.mine ? "mr-2" : "ml-3"}`}>{timeOf(m.created_at)}</span>
                  </div>
                )}
              </div>
            );
          })}
          <div ref={end} />
        </div>
      </div>

      <form onSubmit={send} className="shrink-0 border-t border-line bg-white pb-[calc(env(safe-area-inset-bottom)+8px)] pt-2">
        <div className="mx-auto max-w-[520px] px-3">
          {home.atlas && !text && (
            <div className="-mx-3 mb-2 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]">
              {QUICK.map((q) => (
                <button key={q.n} type="button" onClick={() => { setText(q.t.replace("{first}", first)); box.current?.focus(); }}
                  className="h-8 shrink-0 rounded-full bg-[#F4F1EC] px-3 text-[12.5px] font-medium text-[#6B5B4E]">{q.n}</button>
              ))}
            </div>
          )}
          {hint && <p className="mb-2 text-[12.5px] text-[#A24A3B]">{hint}</p>}
          <div className={`flex items-end gap-2 rounded-[22px] px-2 py-1.5 ${note ? "bg-[#FBF5E6] ring-1 ring-[#E3CF9E]" : "bg-[#F4F5F7]"}`}>
            {home.atlas && (
              <button type="button" onClick={() => setNote((n) => !n)} aria-pressed={note} title="Internal note: only Atlas sees it"
                className={`mb-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${note ? "bg-[#8A6417] text-white" : "text-sub"}`}><IcLock className="h-[18px] w-[18px]" /></button>
            )}
            <textarea ref={box} rows={1} value={text} onChange={(e) => { setText(e.target.value); setHint(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(hover: hover)").matches) { e.preventDefault(); send(); } }}
              placeholder={note ? "Note for Atlas only…" : "Message"} aria-label={note ? "Internal note" : "Message"}
              className="max-h-[132px] min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[16px] leading-snug outline-none placeholder:text-faint" />
            <button disabled={!text.trim() || busy} aria-label={note ? "Save note" : "Send"}
              className="mb-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-white disabled:opacity-30">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

function Launch({ api, home, c, st, mode, refresh, setHome }: { api: HubApi; home: HubHome; c: HubClinic; st: StepState[]; mode: HubMode; refresh: () => Promise<void> | void; setHome: (h: HubHome) => void }) {
  const done = st.filter((s) => s.done).length, next = nextStep(st), stage = stageOf(st);
  const h = health(c), tone = healthTone(h.score);
  const [kick, setKick] = useState(() => toLocalInput(c.kickoff_at));
  const [saving, setSaving] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const atlas = home.atlas;

  async function run(key: string, f: () => Promise<void>) { setSaving(key); try { await f(); await refresh(); } finally { setSaving(null); } }
  const toggle = (s: StepState) => {
    if (!atlas || (s.done && !s.byHand)) return;
    // Optimistic: tick at once, then confirm from the server.
    const marks = { ...c.marks }; if (s.byHand) delete marks[s.key]; else marks[s.key] = new Date().toISOString();
    setHome({ ...home, clinics: home.clinics.map((x) => (x.id === c.id ? { ...x, marks } : x)) });
    run(s.key, () => api.setStep(c.id, s.key, !s.byHand));
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[520px] space-y-3 px-4 pb-[calc(env(safe-area-inset-bottom)+28px)] pt-4">
        <section className={`${card} p-5`}>
          <div className="flex items-baseline gap-2"><b className="text-[34px] font-semibold leading-none tracking-[-0.03em]">{done}</b><span className="text-[15px] text-sub">of {st.length} done</span>
            <span className="ml-auto rounded-full bg-[#EDE6DF] px-2.5 py-1 text-[12px] font-semibold text-[#6B5B4E]">{stage}</span></div>
          <div className="mt-3"><Bar value={done / st.length} tone="bg-[#5E8C74]" /></div>
          <p className="mt-3 text-[14px] text-sub">{next ? <>Next: <span className="font-semibold text-ink">{atlas ? next.title : next.clinic}</span></> : "All done. This clinic is fully live."}</p>
        </section>

        {atlas && c.is_client && isLive(stage) && (
          <section className={`${card} p-5`}>
            <div className="flex items-center gap-3"><span className={`rounded-full px-3 py-1 text-[20px] font-semibold ${TONE[tone]}`}>{h.score}</span>
              <span><span className="block text-[15px] font-semibold">Health</span><span className="block text-[12.5px] text-sub">Desk use, new patients, reply time, billing</span></span></div>
            {h.notes.length > 0 && <ul className="mt-3 space-y-1 text-[13.5px] text-sub">{h.notes.map((n) => <li key={n}>· {n}</li>)}</ul>}
            <p className="mt-3 text-[12.5px] text-faint">{c.patients} patients in the app · {c.patients_30d} joined in the last 30 days</p>
          </section>
        )}

        <section className={`${card} p-5`}>
          <p className="text-[15px] font-semibold">Kickoff call</p>
          {atlas && c.is_client ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input type="datetime-local" value={kick} onChange={(e) => setKick(e.target.value)} aria-label="Kickoff time"
                className="h-11 min-w-0 flex-1 rounded-[12px] bg-[#F4F5F7] px-3 text-[16px]" />
              <button onClick={() => run("kick", () => api.setKickoff(c.id, kick ? new Date(kick).toISOString() : null))}
                className="h-11 rounded-[12px] bg-ink px-4 text-[14px] font-semibold text-white">{saving === "kick" ? "Saving…" : "Save"}</button>
            </div>
          ) : (
            <p className="mt-1 text-[14px] text-sub">{c.kickoff_at ? new Date(c.kickoff_at).toLocaleString(undefined, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not booked yet. Your Atlas lead will send times in the chat."}</p>
          )}
          <p className="mt-3 flex items-center gap-2 text-[13.5px] text-sub">
            Lead: <span className="font-semibold text-ink">{c.lead_name ?? "nobody yet"}</span>
            {atlas && c.is_client && c.lead_user_id !== home.me && (
              <button onClick={() => run("lead", () => api.setLead(c.id, mode.demo ? "andrew" : home.me))} className="ml-auto h-9 rounded-full bg-[#EFEFF1] px-3.5 text-[13px] font-semibold">{saving === "lead" ? "…" : "Make me lead"}</button>
            )}
          </p>
        </section>

        {STAGES.filter((s) => s !== "Active").map((s) => {
          const items = st.filter((x) => x.stage === s);
          return (
            <section key={s} className={`${card} overflow-hidden`}>
              <h3 className="px-5 pb-1 pt-4 text-[12.5px] font-semibold text-sub">{s}</h3>
              <ul>
                {items.map((x) => {
                  const locked = x.done && !x.byHand;
                  const canTap = atlas && c.is_client && !locked;
                  const sub = x.done ? (x.byHand ? "Ticked by Atlas" : `Ticked itself · ${x.auto}`) : x.auto ? `Ticks itself from ${x.auto}` : atlas ? "Tap when done" : "Atlas does this one";
                  const Row = canTap ? "button" : "div";
                  return (
                    <li key={x.key}>
                      <Row {...(canTap ? { onClick: () => toggle(x), type: "button" as const } : {})} className={`flex w-full items-center gap-3 px-5 py-3 text-left ${canTap ? "active:bg-page" : ""}`}>
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${x.done ? "bg-[#5E8C74] text-white" : x === next ? "ring-2 ring-ink" : "ring-[1.5px] ring-[#D5D7DB]"}`}>
                          {x.done && <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 12.5 4 4 8-9" /></svg>}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-[15px] ${x.done ? "text-sub" : "font-medium"}`}>{atlas ? x.title : x.clinic}</span>
                          <span className="block text-[12.5px] text-faint">{saving === x.key ? "Saving…" : sub}{canTap && !x.done && x.auto ? " · or tap to tick by hand" : ""}</span>
                        </span>
                        {canTap && <IcCheck className={`h-5 w-5 shrink-0 ${x.byHand ? "text-[#5E8C74]" : "text-line"}`} />}
                      </Row>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        {atlas && (
          <div className="pt-2 text-center">
            {!c.is_client ? (
              <button onClick={() => run("add", () => api.addClient(c.id))} className="h-12 w-full rounded-[14px] bg-ink text-[15px] font-semibold text-white">Add to clients</button>
            ) : confirmArchive ? (
              <div className={`${card} p-4`}>
                <p className="text-[14px]">Take {c.name} off the client list? The chat stays.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button onClick={() => setConfirmArchive(false)} className="h-11 rounded-[12px] bg-[#EFEFF1] text-[14px] font-semibold">Keep</button>
                  <button onClick={() => run("archive", async () => { await api.archive(c.id); window.location.href = `${base(mode)}?tab=clinics`; })} className="h-11 rounded-[12px] bg-[#A24A3B] text-[14px] font-semibold text-white">Remove</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirmArchive(true)} className="text-[13.5px] font-medium text-sub">Remove from client list</button>
            )}
          </div>
        )}
        {mode.demo && <p className="pt-1 text-center text-[12px] text-faint">Sample clinic · nothing here is saved</p>}
      </div>
    </div>
  );
}

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

