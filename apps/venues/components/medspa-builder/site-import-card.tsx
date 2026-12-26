"use client";
/** Business editor → Treatments / Shop → Import from website (CP-325). Reads the site, you pick, Save publishes. */
import { useState } from "react";
import { Globe, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Business } from "@/lib/types/database";
import type { MedspaConfig } from "@/lib/medspa";
import { addImported, inShop, onMenu, type SiteImport } from "@/lib/site-import";

const money = (c: number | null) => (c == null ? "No price on their site" : `$${(c / 100).toLocaleString("en-US")}`);

export function SiteImportCard({ business, cfg, onChange }: { business: Business; cfg: MedspaConfig; onChange: (next: MedspaConfig) => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [found, setFound] = useState<SiteImport | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());

  async function read(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null); setFound(null); setOff(new Set());
    try {
      const r = await fetch("/api/agency/medspa-import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ business_id: business.id, url }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "The import didn't finish. Please try again.");
      const got = j as SiteImport;
      setFound(got);
      if (!got.treatments.length && !got.products.length) setMsg({ text: "No treatments or products found. Try the link to their services page.", bad: true });
      else if (got.partial) setMsg({ text: "Some pages couldn't be read, so check the list against their site.", bad: true });
    } catch (e2) { setMsg({ text: e2 instanceof Error ? e2.message : "No connection. Please try again.", bad: true }); }
    setBusy(false);
  }

  const newT = found?.treatments.filter((t) => !onMenu(cfg, t.name)) ?? [];
  const newP = found?.products.filter((p) => !inShop(cfg, p.name)) ?? [];
  const pickT = newT.filter((t) => !off.has(`t:${t.name}`));
  const pickP = newP.filter((p) => !off.has(`p:${p.name}`));
  const already = found ? found.treatments.length + found.products.length - newT.length - newP.length : 0;
  const flip = (k: string) => setOff((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; });

  function add() {
    onChange(addImported(cfg, { treatments: pickT, products: pickP }));
    setMsg({ text: `Added ${pickT.length + pickP.length} to the app. Press Save changes to publish them.` });
    setFound(null);
  }

  const group = (title: string, kind: "t" | "p", items: { name: string; price_cents: number | null; description: string; image_url: string | null; category?: string }[]) => items.length > 0 && (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-2 max-h-[420px] divide-y overflow-y-auto rounded-2xl border">
        {items.map((x) => (
          <li key={x.name}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-zinc-50">
              <input type="checkbox" className="h-4 w-4 shrink-0" checked={!off.has(`${kind}:${x.name}`)} onChange={() => flip(`${kind}:${x.name}`)} />
              {x.image_url
                ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={x.image_url} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-zinc-100 text-[10px] text-zinc-500">No photo</span>}
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{x.name}</span>
                <span className="block text-xs text-muted-foreground">{[x.category, money(x.price_cents)].filter(Boolean).join(" · ")}</span>
                <span className="line-clamp-1 text-xs text-muted-foreground">{x.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="rounded-2xl border bg-white p-6">
      <h3 className="flex items-center gap-2 font-semibold"><Globe className="h-4 w-4" />Import from website</h3>
      <p className="mt-1 text-sm text-muted-foreground">Paste the med spa&apos;s link to bring in their treatments and products, with photos and any prices they show. You choose what to add.</p>
      <form onSubmit={read} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input aria-label="Website link" inputMode="url" placeholder="theirmedspa.com" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} />
        <Button type="submit" disabled={busy || !url.trim()} className="bg-zinc-900 text-white hover:bg-zinc-800">{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{busy ? "Reading…" : "Read website"}</Button>
      </form>
      {busy && <p role="status" className="mt-3 text-sm text-muted-foreground">Reading their pages. This can take up to 4 minutes, so keep this page open.</p>}
      {msg && <p role={msg.bad ? "alert" : "status"} className={`mt-3 text-sm ${msg.bad ? "text-red-600" : "text-muted-foreground"}`}>{msg.text}</p>}
      {found && (newT.length > 0 || newP.length > 0) && (
        <>
          {group(`Treatments (${newT.length})`, "t", newT)}
          {group(`Products (${newP.length})`, "p", newP)}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="button" onClick={add} disabled={!pickT.length && !pickP.length} className="bg-zinc-900 text-white hover:bg-zinc-800">Add {pickT.length + pickP.length} to the app</Button>
            <span className="text-xs text-muted-foreground">{pickP.length > 0 && !cfg.shop.enabled ? "Adding products also turns the Shop on. " : ""}{already > 0 ? `${already} already in the app.` : ""}</span>
          </div>
        </>
      )}
      {found && !newT.length && !newP.length && already > 0 && <p className="mt-3 text-sm text-muted-foreground">All {already} items on their site are already in the app.</p>}
    </div>
  );
}
