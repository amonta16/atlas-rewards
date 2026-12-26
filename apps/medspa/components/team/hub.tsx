"use client";
/**
 * CP-294 · Atlas Team hub screens (phone first). Soft med spa look: near-white page, white
 * cards, ink buttons, sage for good, warm sand for "waiting", rose for "at risk".
 *
 *  HubHome    Atlas: Chats / Clinics tabs. Clinic staff: their clinic(s).
 *  HubClinic  one clinic: group chat (Atlas can add internal notes) + the content pool.
 *
 * CP-326 · each clinic also has an Atlas tab: the desk's assistant section, unchanged.
 *
 * CP-295 · onboarding left the app. The checklist, call booking and procedures live in the
 * admin dashboard (atlas-engine.app/agency/onboarding); here a clinic that isn't live yet
 * only wears an "Onboarding" tag.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { IcBack, IcChat, IcFilm, IcLock, IcOut, IcPeople, IcSearch } from "../icons";
import { ContentView } from "../desk/content-view";
import { AtlasView } from "../desk/atlas-view";
import { AtlasHead } from "../atlas/head";
import type { AtlasTeamClinic } from "@/lib/atlas-context";
import { demoDeskApi, liveDeskApi, type DeskApi } from "@/lib/desk-api";
import {
  ago, demoHubApi, health, healthTone, isLive, liveHubApi, looksLikePassword, progress, stageOf, waitingOnAtlas,
  type HubApi, type HubClinic, type HubHome, type HubMsg,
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
/** Past the launch steps (live, or in its first 30 days)? Before that the clinic is onboarding. */
const liveNow = (c: HubClinic) => isLive(stageOf(progress(c)));

function Icon({ c, size = 44 }: { c: { name: string; icon_url: string | null }; size?: number }) {
  const s = { width: size, height: size };
  // eslint-disable-next-line @next/next/no-img-element
  if (c.icon_url) return <img src={c.icon_url} alt="" style={s} className="shrink-0 rounded-[13px] object-cover ring-1 ring-line" />;
  const ini = c.name.split(" ").filter((w) => /\w/.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span style={s} className="grid shrink-0 place-items-center rounded-[13px] bg-[#EDE6DF] text-[14px] font-semibold text-[#6B5B4E]">{ini}</span>;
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
type Tab = "chats" | "clinics";

export function HubHome({ mode, initialTab = "chats" }: { mode: HubMode; initialTab?: Tab }) {
  const api = useApi(mode);
  const { home, error, load } = useHome(api);
  const [tab, setTabState] = useState<Tab>(initialTab);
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
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em]">{tab === "chats" ? "Chats" : "Clinics"}</h1>
          </div>
          {!mode.demo && (
            <a href="/auth/signout?next=/team" className="grid h-10 w-10 place-items-center rounded-full bg-white text-sub shadow-soft" aria-label="Sign out"><IcOut className="h-[18px] w-[18px]" /></a>
          )}
        </header>

        {tab === "chats" && <Chats mode={mode} clinics={home.clinics} />}
        {tab === "clinics" && <Clinics mode={mode} clinics={home.clinics} />}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur" aria-label="Hub">
        <div className="mx-auto grid max-w-[520px] grid-cols-2">
          {([["chats", "Chats", IcChat, unread], ["clinics", "Clinics", IcPeople, 0]] as const).map(([k, label, Ic, n]) => (
            <button key={k} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
              className={`relative flex h-[60px] flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold ${tab === k ? "text-ink" : "text-faint"}`}>
              <Ic className="h-[23px] w-[23px]" strokeWidth={tab === k ? 2 : 1.7} />{label}
              {n > 0 && <span className="absolute left-1/2 top-2 ml-2"><Badge n={n} /></span>}
            </button>
          ))}
        </div>
      </nav>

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
  if (!clinics.length) return <Empty title="No clinics yet" body="Clients added in the admin dashboard show up here with their group chat." />;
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
  const rows = clinics.filter((c) => c.is_client).map((c) => ({ c, live: liveNow(c), h: health(c) }));
  const risk = rows.filter((r) => r.live && healthTone(r.h.score) === "risk").length;
  const onboarding = rows.filter((r) => !r.live).length;
  const reply = clinics.filter(waitingOnAtlas).length;
  if (!rows.length) return <Empty title="No clients yet" body="Clinics show up here once they're added in the admin dashboard, or on their own when their Atlas subscription starts." />;
  // Weakest health on top; clinics still onboarding after the live ones.
  rows.sort((a, b) => (a.live ? a.h.score : 1000) - (b.live ? b.h.score : 1000) || a.c.name.localeCompare(b.c.name));
  return (
    <>
      <div className="mb-4 grid grid-cols-3 gap-2.5">
        {[["Need a reply", reply, reply ? TONE.watch : ""], ["At risk", risk, risk ? TONE.risk : ""], ["Onboarding", onboarding, ""]].map(([l, n, t]) => (
          <div key={l as string} className={`${card} px-3.5 py-3 ${t}`}><b className="block text-[24px] font-semibold leading-none tracking-[-0.02em]">{n as number}</b><span className="mt-1 block text-[12.5px] opacity-80">{l as string}</span></div>
        ))}
      </div>
      <ul className="space-y-2.5">
        {rows.map(({ c, live, h }) => {
          const tone = healthTone(h.score);
          const flags = live ? (tone !== "good" ? h.notes.slice(0, 2) : []) : waitingOnAtlas(c) ? ["Waiting on our reply"] : [];
          return (
            <li key={c.id}>
              <Link href={clinicHref(mode, c)} className={`${card} block px-4 py-3.5 active:scale-[.99]`}>
                <span className="flex items-center gap-3">
                  <Icon c={c} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15.5px] font-semibold">{c.name}</span>
                    <span className="block text-[12.5px] text-sub">{live ? `${c.patients} patients · ${c.patients_30d} new this month` : "Setting up with Atlas"}{c.lead_name ? ` · ${c.lead_name.split(" ")[0]}` : ""}</span>
                  </span>
                  {live
                    ? <span className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${TONE[tone]}`} aria-label={`Health ${h.score}`}>{h.score}</span>
                    : <span className="rounded-full bg-[#EDE6DF] px-2.5 py-1 text-[12px] font-semibold text-[#6B5B4E]">Onboarding</span>}
                </span>
                {flags.length > 0 && <span className={`mt-2 block text-[12.5px] ${live ? "text-[#A24A3B]" : "text-[#8A6417]"}`}>{flags.join(" · ")}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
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
            const href = clinicHref(mode, c);
            return (
              <li key={c.id} className={`${card} p-4`}>
                <div className="flex items-center gap-3"><Icon c={c} /><span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-semibold">{c.name}</span><span className="text-[13px] text-sub">Your team + Atlas</span></span></div>
                <Link href={href} className="mt-4 flex h-12 items-center justify-center gap-2 rounded-[14px] bg-ink text-[14.5px] font-semibold text-white"><IcChat className="h-[18px] w-[18px]" />Chat with the Atlas team{c.unread ? <Badge n={c.unread} light /> : null}</Link>
                <Link href={`${href}${href.includes("?") ? "&" : "?"}tab=atlas`} className="mt-2 flex h-[60px] items-center gap-3 rounded-[14px] bg-[#EAF3FF] px-4">
                  <AtlasHead size={40} />
                  <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-semibold">Ask Atlas</span><span className="block truncate text-[12.5px] text-sub">Who&apos;s due, offers and post ideas</span></span>
                </Link>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link href={`${href}${href.includes("?") ? "&" : "?"}tab=content`} className="flex h-12 items-center justify-center gap-2 rounded-[14px] bg-[#EFEFF1] text-[14.5px] font-semibold"><IcFilm className="h-[18px] w-[18px]" />Camera roll</Link>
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

/* ───────────────────────────────────────── CLINIC ───────────────────────────────────────── */
const QUICK = [
  { n: "Send content", t: "Hi {first}, could the team add a few photos or short clips this week? Open Atlas in this app, then Content, then Camera roll, and tap Add. Rooms, devices and the team (with their OK) all work great." },
  { n: "Add a teammate", t: "Hi {first}, to add someone from your team open Front desk → Team and enter their email. They get their own login and join this chat." },
  { n: "Day 7 check-in", t: "Hi {first}, one week in! How are patients finding the app? I have 10 minutes whenever suits you to look at the first numbers." },
  { n: "Payment link", t: "Hi {first}, your card didn't go through this month. I'll send a secure link to update it. Reply here with any questions." },
];

type Treatment = { id: string; name: string };
export type ClinicTab = "chat" | "atlas" | "content";

export function HubClinic({ mode, clinicId, initialTab = "chat", treatments = [], atlas = null }: { mode: HubMode; clinicId: string; initialTab?: ClinicTab; treatments?: Treatment[]; atlas?: AtlasTeamClinic | null }) {
  const api = useApi(mode);
  const { home, error, load } = useHome(api);
  const [tab, setTabState] = useState<ClinicTab>(atlas ? (initialTab === "content" ? "atlas" : initialTab) : initialTab === "atlas" ? "chat" : initialTab);
  const desk = useMemo<DeskApi | null>(() => (!atlas ? null : mode.demo ? demoDeskApi(atlas.rewards, atlas.treatments, atlas.slug) : liveDeskApi(atlas.id, atlas.slug, atlas.pointsPerDollar)), [atlas, mode.demo]);
  const [toast, setToast] = useState<string | null>(null);
  const say = useCallback((t: string) => { setToast(t); window.setTimeout(() => setToast((x) => (x === t ? null : x)), 3500); }, []);
  const setTab = (t: ClinicTab) => {
    setTabState(t);
    const u = new URL(window.location.href); if (t === "chat") u.searchParams.delete("tab"); else u.searchParams.set("tab", t); window.history.replaceState(null, "", u);
  };
  const c = home?.clinics.find((x) => x.id === clinicId) ?? null;
  // The hub demo's sample clinics borrow the example clinic's menu, under their own name.
  const demoName = mode.demo ? c?.name : undefined;
  const helper = useMemo(() => (atlas ? { ...atlas, name: demoName ?? atlas.name } : null), [atlas, demoName]);

  if (error) return <Shell><p className={`${card} p-6 text-center text-[14.5px] text-sub`}>Couldn&apos;t open this clinic. {error}</p></Shell>;
  if (!home) return <Shell><div className={`${card} h-[60dvh] animate-pulse`} /></Shell>;
  if (!c) return <Shell><Empty title="Not in your hub" body="This clinic isn't on your list yet." /></Shell>;

  const live = liveNow(c), h = health(c);
  const backHref = `${base(mode)}${mode.demo && mode.asClinic ? "?as=clinic" : home.atlas ? "?tab=chats" : "?pick=1"}`;
  const sub = home.atlas ? (c.is_client ? (live ? `Health ${h.score}${h.notes[0] ? ` · ${h.notes[0]}` : ""}` : "Onboarding") : "Not a client") : "Your team + Atlas";

  return (
    <div className="flex h-[100dvh] flex-col bg-[#F4F5F7]">
      <header className="z-10 shrink-0 border-b border-line bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-[520px] items-center gap-2.5 px-2 py-2">
          <Link href={backHref} aria-label="Back" className="grid h-11 w-11 place-items-center rounded-full active:bg-page"><IcBack className="h-6 w-6" /></Link>
          <Icon c={c} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold">{c.name}</span>
            <span className="block truncate text-[12.5px] text-sub">{sub}</span>
          </span>
          <a href={mode.demo ? "/demo/desk" : `/${c.slug}/desk`} className="flex h-9 items-center rounded-full bg-[#EFEFF1] px-3.5 text-[13px] font-semibold">Desk</a>
        </div>
        <div className="mx-auto max-w-[520px] px-4 pb-2.5">
          <div className="grid grid-cols-2 rounded-[13px] bg-[#EFEFF1] p-1" role="tablist">
            {(atlas ? ["chat", "atlas"] as const : ["chat", "content"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-[10px] text-[14px] font-semibold ${tab === t ? "bg-white shadow-[0_1px_3px_rgba(23,27,38,.1)]" : "text-sub"}`}>
                {t === "atlas" && <AtlasHead size={22} still={tab !== "atlas"} />}{t === "chat" ? "Chat" : t === "atlas" ? "Atlas" : "Content"}
              </button>
            ))}
          </div>
        </div>
      </header>
      {tab === "chat"
        ? <Chat api={api} home={home} c={c} onSent={load} />
        : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[520px] px-4 pb-[calc(env(safe-area-inset-bottom)+28px)] pt-4">
              {tab === "atlas" && helper && desk ? (
                <AtlasView api={desk} clinic={helper} isManager={home.atlas || c.my_role === "business_manager"} contentPool inTeamApp startOn={initialTab === "content" ? "roll" : undefined} rollTreatments={treatments} say={say}
                  onGo={(p) => { window.location.assign(`/${helper.slug}/desk?view=${p.to === "patient" ? "due" : p.to === "gifts" || p.to === "treatments" ? "builder" : p.to}`); }} />
              ) : <ContentView clinicId={c.id} demo={mode.demo} isManager={home.atlas || c.my_role === "business_manager"} treatments={treatments} say={say} inTeamApp />}
            </div>
          </div>
        )}
      {toast && <div role="status" className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+24px)] z-50 mx-auto w-fit max-w-[90%] rounded-full bg-ink px-4 py-2.5 text-[13.5px] font-medium text-white shadow-card animate-fade">{toast}</div>}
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
