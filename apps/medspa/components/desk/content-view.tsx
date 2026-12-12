"use client";
/**
 * CP-293 · Content (UNDER CONSTRUCTION): the clinic's shared camera roll.
 *
 * Step 1 of the creative engine. The team adds photos and videos from their
 * phones; managers post shot requests the team fills. Later the engine reads
 * this pool to suggest posts and reels (nothing is analysed or generated yet).
 *
 * Only Atlas admins (and slugs in CONTENT_POOL_SLUGS) see this tab.
 * Patient uploads are kept out of the AI until consent is set up.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { demoPoolApi, kindOf, livePoolApi, POOL_MAX_BYTES, readMeta, type MediaMeta, type PoolApi, type PoolAsset, type PoolPeople, type ShotRequest } from "@/lib/content-pool";
import { IcCheck, IcFilm, IcPeople, IcPlus, IcTrash } from "../icons";
import { Modal } from "./ui";

type Treatment = { id: string; name: string };
type Pending = { key: string; file: File; meta: MediaMeta; preview: string | null; progress: number; error: string | null; done: boolean };

const PEOPLE: { id: PoolPeople; label: string; hint: string }[] = [
  { id: "nobody", label: "Nobody", hint: "Rooms, devices, products" },
  { id: "staff", label: "Staff", hint: "The team, with their OK" },
  { id: "patient", label: "A patient", hint: "Stored, kept out of the AI" },
];
const mb = (b: number | null) => (b == null ? "" : b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(1)} MB`);
const secs = (s: number | null) => (s == null ? "" : s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `0:${String(Math.round(s)).padStart(2, "0")}`);
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} hr ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

export function ContentView({ clinicId, demo, isManager, treatments, say, inTeamApp = false }: {
  clinicId: string; demo: boolean; isManager: boolean; treatments: Treatment[]; say: (t: string) => void;
  /** CP-295 · shown in the Atlas Team app, where the clinic's team sees it too. */
  inTeamApp?: boolean;
}) {
  const api = useMemo<PoolApi>(() => (demo ? demoPoolApi() : livePoolApi(clinicId)), [demo, clinicId]);
  const [assets, setAssets] = useState<PoolAsset[] | null>(null);
  const [requests, setRequests] = useState<ShotRequest[]>([]);
  const [filter, setFilter] = useState<"all" | "photo" | "video" | "held">("all");
  const [open, setOpen] = useState<PoolAsset | null>(null);
  const [newReq, setNewReq] = useState(false);
  // Files picked, waiting for "who's in it?" and upload.
  const [batch, setBatch] = useState<{ items: Pending[]; requestId: string | null } | null>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickFor = useRef<string | null>(null);

  const load = useCallback(() => {
    Promise.all([api.list(), api.requests()])
      .then(([a, r]) => { setAssets(a); setRequests(r); })
      .catch((e) => { setAssets([]); say(/relation|does not exist|schema cache/i.test((e as Error).message) ? "The content pool isn't switched on in the database yet." : (e as Error).message); });
  }, [api, say]);
  useEffect(() => { load(); }, [load]);

  async function picked(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const ok = list.filter((f) => kindOf(f));
    if (ok.length < list.length) say("Only photos and videos can go in the pool.");
    const big = ok.filter((f) => f.size > POOL_MAX_BYTES);
    if (big.length) say(`${big.length === 1 ? "One file is" : `${big.length} files are`} over 50 MB. Trim on the phone first.`);
    const items: Pending[] = await Promise.all(ok.filter((f) => f.size <= POOL_MAX_BYTES).slice(0, 30).map(async (file, i) => ({
      key: `${Date.now()}-${i}-${file.name}`, file, meta: await readMeta(file),
      preview: kindOf(file) === "photo" || kindOf(file) === "video" ? URL.createObjectURL(file) : null,
      progress: 0, error: null, done: false,
    })));
    if (items.length) setBatch({ items, requestId: pickFor.current });
    pickFor.current = null;
    if (libraryRef.current) libraryRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  }
  const addFor = (requestId: string | null) => { pickFor.current = requestId; libraryRef.current?.click(); };

  const shown = (assets ?? []).filter((a) => filter === "all" || (filter === "held" ? a.status === "held" : a.kind === filter));
  const photos = (assets ?? []).filter((a) => a.kind === "photo").length;
  const videos = (assets ?? []).filter((a) => a.kind === "video");
  const footage = videos.reduce((s, v) => s + (v.duration_s ?? 0), 0);
  const openReqs = requests.filter((r) => r.status === "open");
  const tName = (id: string | null) => treatments.find((t) => t.id === id)?.name ?? null;

  return (
    <div className="space-y-5 pb-10">
      <div role="note" className="flex flex-col gap-2 rounded-[16px] border border-dashed border-[#E0B252] bg-[#FFF8E8] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13.5px] leading-snug text-ink">
          <span className="mr-2 inline-flex h-[22px] items-center rounded-full bg-[#F3D48C] px-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6B4A00]">Under construction</span>
          The team&apos;s shared camera roll. Add photos and videos here; later, Atlas turns them into posts and reels for you.
        </p>
        <span className="shrink-0 text-[12.5px] text-[#6B4A00]">{inTeamApp ? "Your team and Atlas see these" : "Only Atlas can see this tab"}</span>
      </div>

      {/* Add */}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <button type="button" onClick={() => addFor(null)} className="flex h-[64px] items-center justify-center gap-2.5 rounded-[18px] bg-ink text-[16px] font-semibold text-white transition active:scale-[0.99]">
          <IcPlus className="h-5 w-5" strokeWidth={2} />Add photos or videos
        </button>
        <button type="button" onClick={() => cameraRef.current?.click()} className="flex h-[64px] items-center justify-center gap-2 rounded-[18px] bg-white px-6 text-[15px] font-semibold text-ink ring-1 ring-line sm:min-w-[180px]">
          <IcFilm className="h-5 w-5" />Record a clip
        </button>
        <input ref={libraryRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => picked(e.target.files)} />
        <input ref={cameraRef} type="file" accept="video/*" capture="environment" hidden onChange={(e) => picked(e.target.files)} />
      </div>

      {/* Shot requests */}
      <section className="rounded-[24px] bg-white p-5 shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-[200px]">
            <h3 className="text-[16px] font-semibold">Shots we need</h3>
            <p className="text-[13px] text-sub">{isManager ? "Ask the team for specific clips. Filled requests will earn team points." : "Your manager's list. Tap one to add clips for it."}</p>
          </div>
          {isManager && <button type="button" onClick={() => setNewReq(true)} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-page px-3.5 text-[13px] font-semibold text-ink ring-1 ring-line"><IcPlus className="h-4 w-4" strokeWidth={2} />New request</button>}
        </div>
        {openReqs.length === 0 ? (
          <p className="rounded-[14px] bg-page px-4 py-5 text-center text-[14px] text-sub">{isManager ? "No open requests. Add one, like \"3 clips of the HydraFacial tip, 5 seconds each\"." : "Nothing requested right now. Add anything good you film."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {openReqs.map((r) => {
              const pct = Math.min(1, r.filled / r.wanted);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-[240px]">
                    <p className="text-[14.5px] font-semibold">{r.title}</p>
                    <p className="text-[12.5px] text-sub">{r.kind === "any" ? "Photos or videos" : r.kind === "video" ? "Videos" : "Photos"}{tName(r.treatment_id) ? ` · ${tName(r.treatment_id)}` : ""}{r.detail ? ` · ${r.detail}` : ""}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="h-1.5 w-28 overflow-hidden rounded-full bg-[#ECEEEF]"><span className="block h-full rounded-full bg-brand" style={{ width: `${pct * 100}%` }} /></span>
                      <span className="text-[12px] font-medium text-sub">{r.filled} of {r.wanted}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => addFor(r.id)} className="h-9 rounded-full bg-ink px-4 text-[13px] font-semibold text-white">Add clips</button>
                  {isManager && <button type="button" onClick={async () => { await api.closeRequest(r.id).catch((e) => say((e as Error).message)); load(); }} className="h-9 rounded-full px-3 text-[13px] font-medium text-sub hover:text-ink">Close</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Pool */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-semibold">The pool</h3>
            <p className="text-[13px] text-sub">{assets === null ? "Loading…" : `${photos} photo${photos === 1 ? "" : "s"} · ${videos.length} video${videos.length === 1 ? "" : "s"}${footage ? ` · ${secs(footage)} of footage` : ""}`}</p>
          </div>
          <div role="tablist" aria-label="Show" className="inline-flex gap-1 rounded-[10px] bg-[#ECEEEF] p-1">
            {([["all", "All"], ["photo", "Photos"], ["video", "Videos"], ["held", "Held"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}
                className={`rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium ${filter === id ? "bg-white text-ink shadow-card" : "text-sub"}`}>{label}</button>
            ))}
          </div>
        </div>
        {assets !== null && shown.length === 0 ? (
          <div className="rounded-[24px] bg-white px-6 py-12 text-center shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]">
            <IcFilm className="mx-auto mb-3 h-8 w-8 text-faint" />
            <p className="text-[15px] font-semibold">{filter === "all" ? "Nothing in the pool yet" : "Nothing here"}</p>
            <p className="mx-auto mt-1 max-w-[40ch] text-[13.5px] text-sub">{filter === "all" ? "Film the room, the devices, the products and the team at work. Short vertical clips of 3 to 10 seconds work best." : "Try another filter."}</p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {shown.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setOpen(a)} className="group relative block aspect-[4/5] w-full overflow-hidden rounded-[16px] bg-[#E9EBED] text-left">
                  <Thumb a={a} />
                  <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 bg-gradient-to-t from-black/60 to-transparent px-2.5 pb-2 pt-8 text-[11.5px] font-medium text-white">
                    <span className="truncate">{tName(a.treatment_id) ?? ago(a.created_at)}</span>
                    {a.kind === "video" && <span className="shrink-0 rounded-full bg-black/45 px-1.5 py-px">{secs(a.duration_s) || "Video"}</span>}
                  </span>
                  {a.people !== "nobody" && (
                    <span className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${a.people === "patient" ? "bg-[#FFE3E3] text-[#9B1C1C]" : "bg-white/90 text-ink"}`}>
                      <IcPeople className="h-3 w-3" strokeWidth={2} />{a.people === "patient" ? "Patient · held" : "Staff"}
                    </span>
                  )}
                  {!a.promo_ok && a.people !== "patient" && <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-sub">Not for promos</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {batch && (
        <UploadSheet api={api} batch={batch} treatments={treatments} request={requests.find((r) => r.id === batch.requestId) ?? null} say={say}
          onClose={(added) => { batch.items.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)); setBatch(null); if (added) load(); }} />
      )}
      {open && (
        <AssetSheet api={api} asset={open} treatments={treatments} canDelete={open.mine || isManager} say={say}
          onClose={(changed) => { setOpen(null); if (changed) load(); }} />
      )}
      {newReq && <RequestSheet api={api} treatments={treatments} say={say} onClose={(added) => { setNewReq(false); if (added) load(); }} />}
    </div>
  );
}

function Thumb({ a }: { a: PoolAsset }) {
  if (!a.url) return <span className="grid h-full place-items-center text-[12px] text-faint">{a.kind === "video" ? "Video" : "Photo"}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  if (a.kind === "photo") return <img src={a.url} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" />;
  return <video src={`${a.url}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />;
}

function PeoplePicker({ value, onChange }: { value: PoolPeople; onChange: (p: PoolPeople) => void }) {
  return (
    <div role="radiogroup" aria-label="Who's in it?" className="grid gap-2 sm:grid-cols-3">
      {PEOPLE.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={value === p.id} onClick={() => onChange(p.id)}
          className={`flex items-baseline justify-between gap-2 rounded-[14px] px-3.5 py-2.5 text-left ring-1 transition sm:block sm:px-3 ${value === p.id ? "bg-ink text-white ring-ink" : "bg-white text-ink ring-line"}`}>
          <span className="block shrink-0 text-[14px] font-semibold">{p.label}</span>
          <span className={`block text-right text-[12px] leading-tight sm:mt-0.5 sm:text-left sm:text-[11.5px] ${value === p.id ? "text-white/70" : "text-sub"}`}>{p.hint}</span>
        </button>
      ))}
    </div>
  );
}

function TreatmentSelect({ value, onChange, treatments }: { value: string | null; onChange: (v: string | null) => void; treatments: Treatment[] }) {
  if (!treatments.length) return null;
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">Treatment <span className="font-normal text-sub">(optional)</span></span>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="h-11 w-full rounded-[12px] bg-white px-3 text-[14.5px] ring-1 ring-line">
        <option value="">Not about one treatment</option>
        {treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>
  );
}

function UploadSheet({ api, batch, treatments, request, say, onClose }: {
  api: PoolApi; batch: { items: Pending[]; requestId: string | null }; treatments: Treatment[]; request: ShotRequest | null;
  say: (t: string) => void; onClose: (added: boolean) => void;
}) {
  const [items, setItems] = useState<Pending[]>(batch.items);
  const [people, setPeople] = useState<PoolPeople>("nobody");
  const [treatment, setTreatment] = useState<string | null>(request?.treatment_id ?? null);
  const [promo, setPromo] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const added = useRef(0);
  const patch = (key: string, p: Partial<Pending>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function go() {
    setBusy(true);
    for (const it of items) {
      if (it.done) continue;
      patch(it.key, { error: null, progress: 0.02 });
      try {
        await api.upload({ file: it.file, meta: it.meta, people, promo_ok: people === "patient" ? false : promo, treatment_id: treatment, note: note.trim() || null, request_id: batch.requestId }, (f) => patch(it.key, { progress: f }));
        patch(it.key, { done: true, progress: 1 });
        added.current += 1;
      } catch (e) {
        patch(it.key, { error: (e as Error).message, progress: 0 });
      }
    }
    setBusy(false);
    const failed = items.length - added.current;
    if (added.current) say(`${added.current} added to the pool${failed > 0 ? `, ${failed} didn't upload` : ""}`);
    if (added.current === items.length) onClose(true);
  }
  const left = items.filter((i) => !i.done).length;

  return (
    <Modal title={request ? `Add to: ${request.title}` : `Add ${items.length} to the pool`} onClose={() => !busy && onClose(added.current > 0)} wide>
      <ul className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
        {items.map((it) => (
          <li key={it.key} className="relative h-[96px] w-[78px] shrink-0 overflow-hidden rounded-[12px] bg-[#E9EBED]">
            {it.preview && (kindOf(it.file) === "video"
              ? <video src={`${it.preview}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={it.preview} alt="" className="h-full w-full object-cover" />)}
            {it.done && <span className="absolute inset-0 grid place-items-center bg-black/35 text-white"><IcCheck className="h-7 w-7" /></span>}
            {it.error && <span className="absolute inset-0 grid place-items-center bg-[#9B1C1C]/70 px-1 text-center text-[10.5px] font-semibold leading-tight text-white">{it.error}</span>}
            {!it.done && it.progress > 0 && <span className="absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-white/50"><span className="block h-full bg-white" style={{ width: `${it.progress * 100}%` }} /></span>}
            <span className="absolute right-1 top-1 rounded-full bg-black/50 px-1.5 text-[10px] font-medium text-white">{it.meta.duration_s ? secs(it.meta.duration_s) : mb(it.file.size)}</span>
          </li>
        ))}
      </ul>

      <p className="mb-2 text-[13px] font-semibold">Who&apos;s in it?</p>
      <PeoplePicker value={people} onChange={setPeople} />
      {people === "patient" && <p className="mt-2 rounded-[12px] bg-[#FFF1F1] px-3 py-2 text-[12.5px] leading-snug text-[#9B1C1C]">Patient photos and videos are stored privately and kept out of the AI and any posts until patient consent is set up.</p>}
      {people === "staff" && <p className="mt-2 text-[12.5px] text-sub">Only add teammates who are happy to appear in the clinic&apos;s marketing.</p>}

      <div className="mt-4 space-y-3">
        <TreatmentSelect value={treatment} onChange={setTreatment} treatments={treatments} />
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold">Note <span className="font-normal text-sub">(optional)</span></span>
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder="e.g. New Dysport promo, the glow after a peel" className="h-11 w-full rounded-[12px] bg-white px-3 text-[14.5px] ring-1 ring-line placeholder:text-faint" />
        </label>
        {people !== "patient" && (
          <label className="flex items-center gap-2.5 text-[14px]">
            <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} className="h-4 w-4 accent-black" />
            OK to use in promos and ads
          </label>
        )}
      </div>

      <button type="button" onClick={go} disabled={busy || left === 0} className="btn-ink mt-6">
        {busy ? "Uploading…" : items.some((i) => i.error) ? `Try again (${left})` : `Add ${left} to the pool`}
      </button>
      <p className="mt-2 text-center text-[12px] text-faint">Keep this open until it finishes. Big videos take a minute on cell data.</p>
    </Modal>
  );
}

function AssetSheet({ api, asset, treatments, canDelete, say, onClose }: {
  api: PoolApi; asset: PoolAsset; treatments: Treatment[]; canDelete: boolean; say: (t: string) => void; onClose: (changed: boolean) => void;
}) {
  const [people, setPeople] = useState<PoolPeople>(asset.people);
  const [treatment, setTreatment] = useState<string | null>(asset.treatment_id);
  const [promo, setPromo] = useState(asset.promo_ok);
  const [note, setNote] = useState(asset.note ?? "");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const dirty = people !== asset.people || treatment !== asset.treatment_id || promo !== asset.promo_ok || (note.trim() || null) !== asset.note;

  async function save() {
    setBusy(true);
    try { await api.update(asset.id, { people, treatment_id: treatment, promo_ok: people === "patient" ? false : promo, note: note.trim() || null }); say("Saved"); onClose(true); }
    catch (e) { say((e as Error).message); setBusy(false); }
  }
  async function del() {
    setBusy(true);
    try { await api.remove(asset); say("Removed from the pool"); onClose(true); }
    catch (e) { say((e as Error).message); setBusy(false); }
  }

  return (
    <Modal title={asset.kind === "video" ? "Video" : "Photo"} onClose={() => onClose(false)} wide>
      <div className="mb-4 overflow-hidden rounded-[16px] bg-black">
        {asset.url ? (asset.kind === "video"
          ? <video src={asset.url} controls playsInline className="mx-auto max-h-[52vh] w-auto" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={asset.url} alt="" className="mx-auto max-h-[52vh] w-auto" />)
          : <p className="py-16 text-center text-[13px] text-white/70">Preview not available</p>}
      </div>
      <p className="mb-4 text-[12.5px] text-sub">
        {[ago(asset.created_at), asset.mine ? "added by you" : null, asset.width && asset.height ? `${asset.width}×${asset.height}${asset.height > asset.width ? " vertical" : ""}` : null, secs(asset.duration_s) || null, mb(asset.bytes) || null, asset.status === "held" ? "held from the AI" : null].filter(Boolean).join(" · ")}
      </p>
      <p className="mb-2 text-[13px] font-semibold">Who&apos;s in it?</p>
      <PeoplePicker value={people} onChange={setPeople} />
      <div className="mt-4 space-y-3">
        <TreatmentSelect value={treatment} onChange={setTreatment} treatments={treatments} />
        <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder="Note" className="h-11 w-full rounded-[12px] bg-white px-3 text-[14.5px] ring-1 ring-line placeholder:text-faint" />
        {people !== "patient" && (
          <label className="flex items-center gap-2.5 text-[14px]">
            <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} className="h-4 w-4 accent-black" />
            OK to use in promos and ads
          </label>
        )}
      </div>
      <div className="mt-6 flex items-center gap-3">
        {canDelete && (confirm
          ? <button type="button" onClick={del} disabled={busy} className="flex h-[52px] items-center gap-1.5 rounded-[14px] bg-[#9B1C1C] px-4 text-[14px] font-semibold text-white"><IcTrash className="h-4 w-4" />Delete for good</button>
          : <button type="button" onClick={() => setConfirm(true)} aria-label="Delete" className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[14px] bg-white text-sub ring-1 ring-line hover:text-[#9B1C1C]"><IcTrash className="h-5 w-5" /></button>)}
        <button type="button" onClick={save} disabled={busy || !dirty} className="btn-ink">{busy ? "Saving…" : "Save"}</button>
      </div>
    </Modal>
  );
}

function RequestSheet({ api, treatments, say, onClose }: { api: PoolApi; treatments: Treatment[]; say: (t: string) => void; onClose: (added: boolean) => void }) {
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [kind, setKind] = useState<"video" | "photo" | "any">("video");
  const [wanted, setWanted] = useState(3);
  const [treatment, setTreatment] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 3) return;
    setBusy(true);
    try { await api.addRequest({ title: title.trim(), detail: detail.trim() || null, kind, wanted, treatment_id: treatment, due_on: null }); say("Request sent to the team"); onClose(true); }
    catch (err) { say((err as Error).message); setBusy(false); }
  }

  return (
    <Modal title="Ask the team for shots" onClose={() => onClose(false)}>
      <form onSubmit={save} className="space-y-3">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold">What do you need?</span>
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value.slice(0, 140))} placeholder="HydraFacial tip in action" className="h-11 w-full rounded-[12px] bg-white px-3 text-[14.5px] ring-1 ring-line placeholder:text-faint" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold">How to shoot it <span className="font-normal text-sub">(optional)</span></span>
          <textarea value={detail} onChange={(e) => setDetail(e.target.value.slice(0, 600))} rows={2} placeholder="Close-up, phone upright, 5 seconds each. No faces." className="w-full rounded-[12px] bg-white px-3 py-2.5 text-[14.5px] ring-1 ring-line placeholder:text-faint" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold">Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-11 w-full rounded-[12px] bg-white px-3 text-[14.5px] ring-1 ring-line">
              <option value="video">Videos</option><option value="photo">Photos</option><option value="any">Either</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold">How many</span>
            <select value={wanted} onChange={(e) => setWanted(Number(e.target.value))} className="h-11 w-full rounded-[12px] bg-white px-3 text-[14.5px] ring-1 ring-line">
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <TreatmentSelect value={treatment} onChange={setTreatment} treatments={treatments} />
        <button type="submit" disabled={busy || title.trim().length < 3} className="btn-ink !mt-5">{busy ? "Sending…" : "Send to the team"}</button>
      </form>
    </Modal>
  );
}

