"use client";
/** App builder → Treatments / Shop → Import from website (CP-325, Atlas admins). Reads the site, you pick, Save publishes. */
import { useState } from "react";
import type { MedspaConfig } from "@/lib/medspa";
import { addImported, inShop, onMenu, type SiteImport } from "@/lib/site-import";

const money = (c: number | null) => (c == null ? "No price on their site" : `$${(c / 100).toLocaleString("en-US")}`);

export function SiteImportPanel<C extends MedspaConfig>({ slug, cfg, setCfg }: { slug: string; cfg: C; setCfg: (c: C) => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [found, setFound] = useState<SiteImport | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());

  async function read(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null); setFound(null); setOff(new Set());
    try {
      const r = await fetch(`/api/${slug}/desk/import-site`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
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
    setCfg(addImported(cfg, { treatments: pickT, products: pickP }));
    setMsg({ text: `Added ${pickT.length + pickP.length} to the app. Press Save changes to publish them.` });
    setFound(null);
  }

  const group = (title: string, kind: "t" | "p", items: { name: string; price_cents: number | null; description: string; image_url: string | null; category?: string }[]) => items.length > 0 && (
    <div className="mt-5">
      <h3 className="text-[14px] font-semibold">{title}</h3>
      <ul className="mt-2 max-h-[420px] divide-y divide-line overflow-y-auto rounded-[20px] border border-line">
        {items.map((x) => (
          <li key={x.name}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-page">
              <input type="checkbox" className="h-4 w-4 shrink-0" checked={!off.has(`${kind}:${x.name}`)} onChange={() => flip(`${kind}:${x.name}`)} />
              {x.image_url
                ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={x.image_url} alt="" className="h-11 w-11 shrink-0 rounded-[12px] object-cover" />
                : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-page text-[10.5px] text-faint">No photo</span>}
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-semibold">{x.name}</span>
                <span className="block text-[12.5px] text-sub">{[x.category, money(x.price_cents)].filter(Boolean).join(" · ")}</span>
                <span className="line-clamp-1 text-[12.5px] text-faint">{x.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <section className="rounded-[26px] bg-white p-6 shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]">
      <h2 className="text-[19px] font-semibold tracking-[-0.01em]">Import from website</h2>
      <p className="mt-1 max-w-[62ch] text-[14px] text-sub">Paste the med spa&apos;s link to bring in their treatments and products, with photos and any prices they show. You choose what to add.</p>
      <form onSubmit={read} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input className="field flex-1" aria-label="Website link" inputMode="url" placeholder="theirmedspa.com" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} />
        <button disabled={busy || !url.trim()} className="h-[50px] shrink-0 rounded-full bg-ink px-6 text-[14px] font-semibold text-white disabled:opacity-50">{busy ? "Reading…" : "Read website"}</button>
      </form>
      {busy && <p role="status" className="mt-3 text-[13.5px] text-sub">Reading their pages. This can take up to 4 minutes, so keep this page open.</p>}
      {msg && <p role={msg.bad ? "alert" : "status"} className={`mt-3 text-[13.5px] ${msg.bad ? "text-red-600" : "text-sub"}`}>{msg.text}</p>}
      {found && (newT.length > 0 || newP.length > 0) && (
        <>
          {group(`Treatments (${newT.length})`, "t", newT)}
          {group(`Products (${newP.length})`, "p", newP)}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={add} disabled={!pickT.length && !pickP.length} className="h-11 rounded-full bg-ink px-6 text-[14px] font-semibold text-white disabled:opacity-50">Add {pickT.length + pickP.length} to the app</button>
            <span className="text-[13px] text-sub">{pickP.length > 0 && !cfg.shop.enabled ? "Adding products also turns the Shop on. " : ""}{already > 0 ? `${already} already in the app.` : ""}</span>
          </div>
        </>
      )}
      {found && !newT.length && !newP.length && already > 0 && <p className="mt-3 text-[13.5px] text-sub">All {already} items on their site are already in the app.</p>}
    </section>
  );
}
