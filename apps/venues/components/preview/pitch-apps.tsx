"use client";
/** PitchApps — CP-323 · paste spas (one per line), build them three at a time, then open, fix or delete them. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2 } from "lucide-react";

export type PitchAppRow = {
  id: string; slug: string; url: string; open_url: string; business_name: string; website: string | null; status: string;
  build_error: string | null; treatments_are_examples: boolean; logo_is_monogram: boolean; built_at: string | null; created_at: string;
};
type Job = { name: string; state: "waiting" | "building" | "done" | "failed"; note?: string; url?: string };

const AT_ONCE = 3;
const input = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200";

async function call(method: string, body: unknown): Promise<{ ok: boolean; error?: string; url?: string; build_error?: string | null }> {
  try {
    const r = await fetch("/api/preview/tour", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ...j, ok: true } : { ok: false, error: j.error ?? `Failed (${r.status})` };
  } catch { return { ok: false, error: "Network error" }; }
}

export function PitchApps({ rows }: { rows: PitchAppRow[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; logo_url: string; primary: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function build(e: React.FormEvent) {
    e.preventDefault();
    const list = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 60).map((l) => {
      const [business_name, website, phone, address] = l.split("|").map((x) => x.trim());
      return { business_name, website, phone, address };
    });
    if (!list.length) return;
    setRunning(true);
    setJobs(list.map((l) => ({ name: l.business_name, state: "waiting" })));
    const put = (i: number, p: Partial<Job>) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...p } : j)));
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
      while (next < list.length) {
        const i = next++;
        put(i, { state: "building" });
        const r = await call("POST", list[i]);
        put(i, r.ok ? { state: "done", url: r.url, note: r.build_error ?? undefined } : { state: "failed", note: r.error });
      }
    }));
    setRunning(false);
    setText("");
    router.refresh();
  }

  async function act(id: string, method: string, body: Record<string, unknown>) {
    setBusy(id); setMsg(null);
    const r = await call(method, { id, ...body });
    setBusy(null);
    if (!r.ok) setMsg(r.error ?? "That didn't work.");
    else { setEdit(null); router.refresh(); }
  }

  return (
    <>
      <form onSubmit={build} className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="text-sm font-medium text-slate-700">Med spas, one per line: name | website | phone | address (only the name is required)
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} disabled={running} placeholder={"Glow Aesthetics | glowaesthetics.com\nPure Skin | pureskin.com | (661) 555-0100"} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-mono text-[13px]" />
        </label>
        <button disabled={running || !text.trim()} className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-60">
          {running && <Loader2 className="h-4 w-4 animate-spin" />}{running ? "Building… keep this page open" : "Build apps"}
        </button>
        {jobs.length > 0 && (
          <ul className="mt-4 grid gap-1 text-sm" aria-live="polite">
            {jobs.map((j, i) => (
              <li key={i} className={j.state === "failed" ? "text-red-700" : j.state === "done" ? "text-emerald-700" : "text-slate-500"}>
                {j.name}: {j.state}{j.note ? ` (${j.note})` : ""} {j.url && <a href={j.url} target="_blank" rel="noreferrer" className="font-semibold underline">Open</a>}
              </li>
            ))}
          </ul>
        )}
      </form>
      {msg && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{msg}</p>}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Med spa</th><th className="px-4 py-3">Built with</th><th className="px-4 py-3">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">No pitch apps yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-3">
                  <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline">{r.business_name}<ExternalLink className="h-3.5 w-3.5" /></a>
                  <div className="text-xs text-slate-500">{r.website ?? "no website"}</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {r.status === "building" ? "building…" : `${r.logo_is_monogram ? "initials" : "logo"} · ${r.treatments_are_examples ? "example menu" : "their menu"}`}
                  {r.build_error && <div className="mt-1 max-w-[320px] text-slate-400">{r.build_error}</div>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
                    <a href={r.open_url} className="text-sky-700 hover:underline">Open in MedSpa App</a>
                    <button type="button" disabled={!!busy} onClick={() => setEdit(edit?.id === r.id ? null : { id: r.id, logo_url: "", primary: "" })} className="text-slate-700 hover:underline">Fix logo or color</button>
                    <button type="button" disabled={!!busy} onClick={() => act(r.id, "PATCH", { rebuild: true })} className="text-slate-700 hover:underline">Rebuild</button>
                    <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(`Delete ${r.business_name}'s pitch app? Its link stops working.`)) void act(r.id, "DELETE", {}); }} className="text-red-700 hover:underline">Delete</button>
                    {busy === r.id && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                  </div>
                  {edit?.id === r.id && (
                    <form onSubmit={(e) => { e.preventDefault(); void act(r.id, "PATCH", { logo_url: edit.logo_url, primary: edit.primary }); }} className="mt-3 flex flex-wrap gap-2">
                      <input aria-label="Logo image link" placeholder="Logo image link" value={edit.logo_url} onChange={(e) => setEdit({ ...edit, logo_url: e.target.value })} className={`${input} max-w-[260px]`} />
                      <input aria-label="Main color" placeholder="#8A5A44" value={edit.primary} onChange={(e) => setEdit({ ...edit, primary: e.target.value })} className={`${input} max-w-[120px]`} />
                      <button disabled={!!busy} className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white">Save</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
