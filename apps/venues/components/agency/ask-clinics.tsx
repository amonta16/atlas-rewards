"use client";
/** CP-342 · Admin → Ask Tab: one row per med spa, its on/off switch, this month's AI cost and who's waiting. */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export type AskClinicRow = {
  id: string; slug: string; name: string; demo: boolean; enabled: boolean; missing: string[];
  /** People with a login at the clinic who can answer messages. */
  staff?: number;
  questions: number; cents: number; cap_cents: number; agreed: number; conversations: number; waiting: number; oldest_waiting: string | null;
};

const NEEDS: Record<string, string> = { photo: "a welcome photo", phone: "a phone number", menu: "treatments on the menu" };
const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;
function ago(iso: string): string {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 36e5);
  return h < 1 ? "under an hour" : h < 48 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.floor(h / 24)} days`;
}

export function AskClinics({ initial, origin }: { initial: AskClinicRow[]; origin: string }) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const on = rows.filter((r) => r.enabled).length, waiting = rows.reduce((n, r) => n + r.waiting, 0), cents = rows.reduce((n, r) => n + Number(r.cents), 0);

  async function flip(r: AskClinicRow) {
    setBusy(r.id); setError(null);
    const { data, error: failed } = await createClient().rpc("ask_set", { p_business_id: r.id, p_on: !r.enabled });
    setBusy(null);
    const s = data as { enabled?: boolean; missing?: string[] } | null;
    if (failed || !s) return setError({ id: r.id, text: failed?.message ?? "That didn't save. Try again." });
    setRows((all) => all.map((x) => (x.id === r.id ? { ...x, enabled: !!s.enabled, missing: s.missing ?? x.missing } : x)));
  }

  if (!rows.length) return <p className="mt-8 text-sm text-slate-500">No med spas yet.</p>;
  return (
    <>
      <dl className="mt-6 grid max-w-3xl grid-cols-3 gap-3">
        {[["Clinics with Ask on", `${on} of ${rows.length}`], ["Patients waiting", String(waiting)], ["AI cost this month", dollars(cents)]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-slate-200 bg-white p-4"><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-1 text-xl font-semibold text-slate-900">{v}</dd></div>
        ))}
      </dl>
      <ul className="mt-5 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {rows.map((r) => {
          const blocked = !r.enabled && r.missing.length > 0;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
              <div className="min-w-[220px] flex-1">
                <p className="font-semibold text-slate-900">{r.name}{r.demo && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">Demo</span>}</p>
                {blocked ? <p className="mt-0.5 text-sm text-slate-500">Needs {r.missing.map((m) => NEEDS[m] ?? m).join(", ")} first</p>
                  : <p className="mt-0.5 text-sm text-slate-500">{r.enabled ? "On" : "Turned off"}</p>}
                {r.enabled && r.staff === 0 && <p className="mt-0.5 text-sm text-amber-700">No team logins yet, so its messages come to Atlas admins</p>}
                <p className="mt-1 flex gap-4 text-sm">
                  <a href={`${origin}/${r.slug}/desk?view=builder`} target="_blank" rel="noreferrer" className="font-medium text-ocean-hover underline">App Builder</a>
                  {r.enabled && <a href={`${origin}/${r.slug}/ask`} target="_blank" rel="noreferrer" className="font-medium text-ocean-hover underline">See it</a>}
                </p>
                {error?.id === r.id && <p role="alert" className="mt-2 text-sm text-rose-700">{error.text}</p>}
              </div>
              <div className="w-40 text-sm">
                <p className={cn("font-semibold", r.waiting ? "text-amber-700" : "text-slate-900")}>{r.waiting ? `${r.waiting} waiting` : r.conversations ? "All answered" : "No messages yet"}</p>
                <p className="text-slate-500">{r.waiting && r.oldest_waiting ? `Longest: ${ago(r.oldest_waiting)}` : `${r.conversations} conversation${r.conversations === 1 ? "" : "s"}`}</p>
              </div>
              <div className="w-44 text-sm">
                <p className="font-semibold text-slate-900">{dollars(Number(r.cents))} of {dollars(r.cap_cents)}</p>
                <p className="text-slate-500">{r.questions} AI answer{r.questions === 1 ? "" : "s"} this month</p>
              </div>
              <button type="button" role="switch" aria-checked={r.enabled} aria-label={`Ask tab for ${r.name}`} disabled={blocked || busy !== null} onClick={() => void flip(r)}
                className={cn("relative ml-auto h-7 w-12 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50", r.enabled ? "bg-ocean" : "bg-slate-300")}>
                {busy === r.id ? <Loader2 className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-spin text-white" />
                  : <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", r.enabled ? "left-6" : "left-1")} />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-500">When a clinic reaches its monthly AI cost, its patients get menu answers and &ldquo;message the team&rdquo; until the 1st.</p>
    </>
  );
}
