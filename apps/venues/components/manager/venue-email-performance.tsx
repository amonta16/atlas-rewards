"use client";
/**
 * CP-286 · Desk → Campaigns → Automations → Performance (venues).
 *
 * The venue version of the med spa offer Performance panel: what one email journey did.
 *   funnel   emails delivered → opened → tapped a link → came back (checked in or bought 2 h – 7 days later)
 *   card     what those players spent within 7 days of the email
 *   chart    the last 8 weeks, sent vs came back
 *   emails   each email in the journey on its own (journeys with more than one)
 *   history  who got it and what they did
 * Read from venue_email_performance (managers + Atlas admins).
 */
import { useEffect, useMemo, useState } from "react";
import { X, Mail, MailOpen, MousePointerClick, DoorOpen, Receipt, Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Business } from "@/lib/types/database";
import type { VenueJourney } from "@/lib/automations/venue-email-build";

export type EmailSummary = { sent: number; opened: number; clicked: number; came_back: number; held: number };
type Perf = EmailSummary & {
  spent_cents: number; spenders: number; last_sent_at: string | null;
  weeks: { week: string; sent: number; opened: number; clicked: number; came_back: number }[];
  emails: { node_id: string; label: string; sent: number; opened: number; clicked: number; came_back: number }[];
  history: { who: string; subject: string; sent_at: string; opened_at: string | null; clicked_at: string | null; back_at: string | null; spent_cents: number }[];
};

const EMPTY: Perf = { sent: 0, opened: 0, clicked: 0, came_back: 0, held: 0, spent_cents: 0, spenders: 0, last_sent_at: null, weeks: [], emails: [], history: [] };
const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");

export function VenueEmailPerformance({ business, journey, live, onClose }: { business: Business; journey: VenueJourney; live: boolean; onClose: () => void }) {
  const brand = business.brand_colors.primary;
  const [d, setD] = useState<Perf | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    if (!live) { setD(EMPTY); return; }
    createClient().rpc("venue_email_performance", { p_business_id: business.id, p_key: journey.key, p_days: 90 })
      .then(({ data, error }) => {
        if (off) return;
        if (error) setErr(/function|does not exist|42883/i.test(error.message) ? null : error.message);
        setD(error ? EMPTY : ({ ...EMPTY, ...(data as Partial<Perf>) } as Perf));
      });
    return () => { off = true; };
  }, [business.id, journey.key, live]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const stages = d ? [
    { n: d.sent, label: "emails delivered", Icon: Mail },
    { n: d.opened, label: "opened", Icon: MailOpen },
    { n: d.clicked, label: "tapped a button", Icon: MousePointerClick },
    { n: d.came_back, label: "came back", Icon: DoorOpen },
  ] : [];
  const peak = useMemo(() => Math.max(1, ...(d?.weeks ?? []).map((w) => w.sent)), [d]);

  return (
    <div className="fixed inset-0 z-[60] bg-zinc-950/55 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={onClose}>
      <div className="w-full max-w-3xl rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${journey.name} performance`}>
        <div className="flex items-start gap-3 p-5 border-b">
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-black text-zinc-900">Performance</h3>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[13.5px] text-zinc-600">
              <span className="font-bold text-zinc-900">{journey.name}</span>
              {d?.last_sent_at && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11.5px]">Last sent {when(d.last_sent_at)}</span>}
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11.5px]">Last 90 days</span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="h-10 w-10 rounded-full bg-zinc-100 hover:bg-zinc-200 grid place-items-center shrink-0" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        <div className="p-5 space-y-4">
          {err && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700">{err}</p>}
          {!d && <div className="h-56 animate-pulse rounded-2xl bg-zinc-100" />}

          {d && d.sent === 0 && (
            <div className="rounded-2xl bg-zinc-50 px-5 py-10 text-center">
              <p className="text-[14.5px] text-zinc-600">Nothing sent yet. Results show up here once this journey emails its first player.</p>
              {d.held > 0 && (
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[12.5px] font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" /> {d.held} {d.held === 1 ? "email is" : "emails are"} waiting to go out
                </p>
              )}
            </div>
          )}

          {d && d.sent > 0 && <>
            {/* Overview: the funnel + what they spent */}
            <section className="rounded-2xl bg-zinc-50 p-4">
              <p className="text-[11.5px] font-black uppercase tracking-[0.12em] text-zinc-400">Overview</p>
              <div className="mt-3 grid items-center gap-4 sm:grid-cols-[1fr_190px]">
                <ol className="flex flex-col items-center gap-1.5" aria-label="Email funnel">
                  {stages.map((s, i) => {
                    const a = [0.14, 0.32, 0.6, 1][i];
                    return (
                      <li key={s.label} style={{ width: `${100 - i * 13}%`, background: `color-mix(in srgb, ${brand} ${Math.round(a * 100)}%, white)`, clipPath: "polygon(0 0, 100% 0, 96% 100%, 4% 100%)" }}
                        className={cn("flex h-11 items-center justify-center gap-1.5 text-[13.5px] font-bold", a > 0.5 ? "text-white" : "text-zinc-900")}>
                        <s.Icon className="h-4 w-4" strokeWidth={2.2} />
                        <span className="tabular-nums">{s.n.toLocaleString("en-US")}</span>
                        <span className="font-semibold">{s.label}</span>
                        {i > 0 && <span className={cn("ml-1 text-[11.5px] font-semibold", a > 0.5 ? "text-white/80" : "text-zinc-500")}>{pct(s.n, d.sent)}</span>}
                      </li>
                    );
                  })}
                </ol>
                <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
                  <p className="flex items-center justify-center gap-1.5 text-[12px] font-semibold text-zinc-500"><Receipt className="h-3.5 w-3.5" />Spent in the next 7 days</p>
                  <p className="mt-1 text-[30px] font-black leading-none tracking-tight tabular-nums" style={{ color: brand }}>{usd(d.spent_cents)}</p>
                  <p className="mt-2 text-[12px] text-zinc-500">
                    {d.spenders} {d.spenders === 1 ? "player" : "players"}{d.spenders > 0 ? ` · ${usd(Math.round(d.spent_cents / d.spenders))} avg.` : ""}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[11.5px] text-zinc-400">
                Came back = checked in or bought something between 2 hours and 7 days after the email (the first 2 hours are left out, since
                many emails go out while the player is still at the counter). Spent = purchases rung up in that window.
                Opens run high because Apple Mail loads every email&apos;s images.
              </p>
            </section>

            {/* Last 8 weeks */}
            <section className="rounded-2xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13.5px] font-bold text-zinc-900">Last 8 weeks</p>
                <div className="flex items-center gap-3 text-[11.5px] text-zinc-500">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: `color-mix(in srgb, ${brand} 30%, white)` }} />Sent</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: brand }} />Came back</span>
                </div>
              </div>
              <div className="mt-4 grid h-40 grid-cols-8 items-end gap-2" role="img" aria-label="Emails sent and players who came back, per week">
                {d.weeks.map((w) => (
                  <div key={w.week} className="flex h-full flex-col items-center justify-end gap-1">
                    <div className="relative flex w-full flex-1 items-end justify-center">
                      <div className="flex w-full max-w-[34px] flex-col justify-end overflow-hidden rounded-t-md" title={`${w.sent} sent · ${w.came_back} came back`}
                        style={{ height: `${(w.sent / peak) * 100}%`, minHeight: w.sent ? 4 : 0, background: `color-mix(in srgb, ${brand} 30%, white)` }}>
                        <div className="w-full" style={{ height: `${w.sent ? (w.came_back / w.sent) * 100 : 0}%`, background: brand }} />
                      </div>
                    </div>
                    <span className="text-[10.5px] text-zinc-400 tabular-nums">{day(w.week)}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Each email in the journey */}
            {d.emails.length > 1 && (
              <section className="rounded-2xl border p-3">
                <p className="px-1 text-[13.5px] font-bold text-zinc-900">Each email</p>
                <div className="mt-2 grid grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,0.6fr))] gap-2 px-2 text-[11.5px] text-zinc-400">
                  <span>Email</span><span className="text-right">Sent</span><span className="text-right">Opened</span><span className="text-right">Tapped</span><span className="text-right">Came back</span>
                </div>
                <ul className="mt-1 space-y-1">
                  {d.emails.map((e) => (
                    <li key={e.node_id} className="grid grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,0.6fr))] items-center gap-2 rounded-xl bg-zinc-50 px-2 py-2 text-[13px] tabular-nums">
                      <span className="truncate font-semibold">{e.label.replace(/^Email:\s*/i, "").replace(/^./, (c) => c.toUpperCase())}</span>
                      <span className="text-right">{e.sent}</span>
                      <span className="text-right">{pct(e.opened, e.sent)}</span>
                      <span className="text-right">{pct(e.clicked, e.sent)}</span>
                      <span className="text-right font-bold" style={{ color: brand }}>{e.came_back}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Who */}
            <section className="rounded-2xl border p-3">
              <p className="px-1 text-[13.5px] font-bold text-zinc-900">History</p>
              <div className="mt-2 grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_80px] gap-3 px-2 text-[11.5px] text-zinc-400"><span>Player</span><span>Sent</span><span className="text-right">Spent</span></div>
              <ul className="mt-1 space-y-1">
                {d.history.map((h, i) => (
                  <li key={`${h.who}-${h.sent_at}-${i}`} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_80px] items-center gap-3 rounded-xl bg-zinc-50 px-2 py-2 text-[13px]">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-semibold">{h.who}</span>
                        {h.back_at ? <Chip tone="good">Came back</Chip> : h.clicked_at ? <Chip tone="brand" brand={brand}>Tapped</Chip> : h.opened_at ? <Chip>Opened</Chip> : <Chip tone="faint">Not opened</Chip>}
                      </span>
                      <span className="block truncate text-[11.5px] text-zinc-500">{h.subject}</span>
                    </span>
                    <span className="truncate text-zinc-500">{when(h.sent_at)}</span>
                    <span className={cn("text-right font-bold tabular-nums", h.spent_cents ? "" : "text-zinc-300")}>{h.spent_cents ? usd(h.spent_cents) : "-"}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>}
        </div>
      </div>
    </div>
  );
}

function Chip({ children, tone, brand }: { children: React.ReactNode; tone?: "good" | "brand" | "faint"; brand?: string }) {
  return (
    <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-bold ring-1",
      tone === "good" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : tone === "faint" ? "bg-white text-zinc-400 ring-zinc-200" : "bg-white text-zinc-600 ring-zinc-200")}
      style={tone === "brand" ? { color: brand, boxShadow: `inset 0 0 0 1px ${brand}55` } : undefined}>{children}</span>
  );
}
