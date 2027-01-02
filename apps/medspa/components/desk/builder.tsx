"use client";
/**
 * Desk → App builder (Dermis-style). Only what the med spa app and the desk
 * use, nothing venue-specific. Saves the same businesses columns the patient
 * app reads (medspa_config, brand, contact), so the app updates on next open.
 *
 *   Brand        · name, logo, app icon, colour, home photo (Atlas admins only)
 *   Clinic       · phone, address, Google review link, welcome line
 *   Treatments   · the menu (price, member price, recall, aftercare, booking link, photo)
 *   Memberships  · plans (medspa_config.memberships)
 *   Shop         · on/off, how patients pay, pay over time, items
 *   Booking      · the one way patients book
 *
 * CP-238: the first tab is Journey, every follow-up in one place:
 *   Automated offers (birthday, holiday, win-back gifts) · One-time offers
 *   (scratch-card promos, was Desk → Offers) · Automations (CP-249: every
 *   manager, with a preview of each email, see automations-view.tsx).
 * CP-263: Campaigns (a planning page with nothing to run) is gone, and the
 * Skin scan tab holds the patients' scans (was a sidebar page) next to its setup.
 */
import { AreaArt } from "@/components/area-art";
import { AREAS, areasOf, MAX_AREAS } from "@/lib/treatment-areas";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { glidePanel } from "../glide";
import { createClient } from "@atlas/core/supabase/client";
import { shrinkImage } from "@atlas/core/shrink-image";
import type { BuilderData } from "@/lib/builder-data";
import { askHeading, DEFAULT_MEDSPA_ASK, type MedspaAsk, BOOKING_METHOD_LABEL, cherryLink, FINANCING_LIMITS, payPlan, withPayPlan, type PayPlan, type FinancingMethod, MEDSPA_CATEGORIES, MEDSPA_STARTER_SHOP, MEDSPA_STARTER_TREATMENTS, cleanUrl, newId, readMedspaConfig, type BookingMethod, type MedspaConfig, type MedspaShopItem, type MedspaTreatment } from "@/lib/medspa";
import type { MedspaPlan } from "@/lib/plans";
import type { AskState, DeskApi, GiftChoice, GiftOffer, RewardRow } from "@/lib/desk-api";
import { giftChoiceLabel, giftChoiceProblem, occasionGreeting } from "@/lib/gift-choices";
import { AutomationsSection } from "./automations-view";
import { Modal } from "./ui";
import { RewardsView } from "./manager-views";
import { AtlasHead } from "../atlas/head";
import { IcChart, IcCheck, IcMore } from "../icons";
import { OffersView } from "./marketing-views";
import { EngineGate, LockPill, useEngineLocked } from "./engine-lock";
import { offerArtPath, offerArtUrl } from "@/lib/offer-art";
import { OfferPerformance } from "./offer-performance";
import { SiteImportPanel } from "./site-import-panel";

export type Section = "ask" | "brand" | "clinic" | "treatments" | "skinscan" | "memberships" | "shop" | "booking" | "providers" | "results" | "care" | "gifts" | "oneoff" | "automations" | "rewards" | "scans";
type Tab = "journey" | "products" | "ask" | "skinscan" | "membership" | "rewards" | "settings";
type Cfg = MedspaConfig & { memberships?: MedspaPlan[] };
const shadow = "shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]";
const dollars = (c: number | null | undefined) => (c == null ? "" : String(c / 100));
const toCents = (v: string) => { const n = parseFloat(v.replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : null; };
const price = (c: number | null | undefined) => (c == null || c <= 0 ? "No price yet" : `$${(c / 100).toLocaleString("en-US")}`);

export function BuilderView({ clinic, canBrand, initial, say, api, initialSection = "gifts", offersOn, scans }: {
  clinic: { id: string; slug: string; name: string; demo: boolean }; canBrand: boolean; initial: BuilderData; say: (t: string) => void; api: DeskApi; initialSection?: Section;
  offersOn: boolean;
  /** CP-263: the patients' skin scans (was its own sidebar page), shown under Skin scan → Scans. */
  scans?: ReactNode;
}) {
  const [d, setD] = useState<BuilderData>(initial);
  const [cfg, setCfg] = useState<Cfg>(() => readMedspaConfig(initial.cfg) as Cfg);
  const [base, setBase] = useState(() => JSON.stringify([initial, readMedspaConfig(initial.cfg)]));
  const [section, setSection] = useState<Section>(initialSection);
  const panel = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const dirty = useMemo(() => JSON.stringify([d, cfg]) !== base, [d, cfg, base]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  async function upload(raw: File, bucket: "business-heroes" | "business-logos", folder: string): Promise<string | null> {
    if (clinic.demo) return URL.createObjectURL(raw);
    // Shrink before upload so the app can show the stored file as-is
    // (no paid Supabase image transform). Logos stay small, heroes 1600px.
    const file = await shrinkImage(raw, bucket === "business-logos" ? 1024 : 1600);
    const sb = createClient();
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${clinic.id}/${folder}/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, { upsert: true, cacheControl: "31536000", contentType: file.type || undefined });
    if (error) { say(error.message); return null; }
    return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  // CP-279: voice notes for automated offers (public voice-messages bucket; managers and staff can write).
  async function uploadVoice(file: Blob, ext: string): Promise<string | null> {
    if (clinic.demo) return URL.createObjectURL(file);
    const sb = createClient();
    const path = `${clinic.id}/offers/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("voice-messages").upload(path, file, { upsert: true, cacheControl: "31536000", contentType: file.type || `audio/${ext}` });
    if (error) { say(error.message); return null; }
    return sb.storage.from("voice-messages").getPublicUrl(path).data.publicUrl;
  }

  async function save() {
    setSaving(true);
    try {
      if (!clinic.demo) {
        const patch: Record<string, unknown> = {
          medspa_config: cfg,
          contact_info: { ...d.contactRaw, phone: d.phone.trim(), address: d.address.trim() },
          google_review_url: d.google_review_url.trim() || null,
          welcome_message: d.welcome_message.trim() || null,
        };
        if (canBrand) Object.assign(patch, { name: d.name.trim(), logo_url: d.logo_url, app_icon_url: d.app_icon_url, hero_image_url: d.hero_image_url, brand_colors: { ...d.brandRaw, primary: d.primary } });
        const { error } = await createClient().from("businesses").update(patch).eq("id", clinic.id);
        if (error) throw new Error(error.message);
      }
      setBase(JSON.stringify([d, cfg]));
      say(clinic.demo ? "Saved (demo: not stored)" : "Saved · live in the app");
    } catch (e) { say((e as Error).message); }
    setSaving(false);
  }

  const TABS: { id: Tab; label: string; subs: { id: Section; label: string }[] }[] = [
    { id: "journey", label: "Journey", subs: [{ id: "gifts", label: "Automated offers" }, { id: "oneoff", label: "One-time offers" }, { id: "automations", label: "Automations" }] },
    { id: "products", label: "Products", subs: [{ id: "treatments", label: "Treatments" }, { id: "shop", label: "Shop" }, { id: "results", label: "Results" }] },
    { id: "ask", label: "Ask", subs: [{ id: "ask", label: "Ask" }] },
    // CP-263: the scans page moved in from the sidebar, next to its setup.
    { id: "skinscan", label: "Skin scan", subs: [...(scans ? [{ id: "scans" as Section, label: "Scans" }] : []), { id: "skinscan", label: "Setup" }] },
    { id: "membership", label: "Membership", subs: [{ id: "memberships", label: "Plans" }] },
    { id: "rewards", label: "Rewards", subs: [{ id: "rewards", label: "Rewards" }] },
    { id: "settings", label: "Settings", subs: [...(canBrand ? [{ id: "brand" as Section, label: "Brand" }] : []), { id: "clinic", label: "Clinic details" }, { id: "booking", label: "Booking" }, { id: "providers", label: "Providers" }, { id: "care", label: "Care & recall" }] },
  ];
  const tab = TABS.find((t) => t.subs.some((x) => x.id === section)) ?? TABS[0];
  // Phase 3: the section panel slides the way the tabs go.
  const order = TABS.flatMap((t) => t.subs.map((x) => x.id));
  const go = (next: Section) => {
    if (next === section) return;
    glidePanel(panel.current, order.indexOf(next) > order.indexOf(section) ? "next" : "prev", () => setSection(next));
  };

  return (
    <div className="pb-28">
      <nav aria-label="App builder" className="no-scrollbar -mt-2 flex gap-6 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => go(t.subs[0].id)} className={`relative shrink-0 pb-2.5 text-[13.5px] ${tab.id === t.id ? "font-semibold text-brand" : "text-sub hover:text-ink"}`}>
            {t.label}{tab.id === t.id && <span className="absolute inset-x-0 bottom-[-1px] h-[2px] rounded-full bg-brand" />}
          </button>
        ))}
      </nav>
      {tab.subs.length > 1 && (
        <div className="no-scrollbar mt-3 inline-flex max-w-full gap-1 overflow-x-auto rounded-[10px] bg-[#ECEEEF] p-1">
          {tab.subs.map((x) => (
            <button key={x.id} type="button" onClick={() => go(x.id)} className={`shrink-0 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium ${section === x.id ? "bg-white text-ink shadow-card" : "text-sub"}`}>{x.label}</button>
          ))}
        </div>
      )}
      <div ref={panel} className="mt-4">
        <div className="min-w-0 space-y-5">
          {section === "brand" && canBrand && <BrandSection d={d} set={(p) => setD({ ...d, ...p })} upload={upload} />}
          {section === "clinic" && <ClinicSection d={d} set={(p) => setD({ ...d, ...p })} />}
          {(section === "treatments" || section === "shop") && canBrand && !clinic.demo && <SiteImportPanel slug={clinic.slug} cfg={cfg} setCfg={setCfg} />}
          {section === "treatments" && <TreatmentsSection cfg={cfg} setCfg={setCfg} upload={upload} />}
          {section === "memberships" && <PlansSection cfg={cfg} setCfg={setCfg} upload={upload} />}
          {section === "shop" && <ShopSection cfg={cfg} setCfg={setCfg} upload={upload} />}
          {section === "booking" && <BookingSection cfg={cfg} setCfg={setCfg} />}
          {section === "providers" && <ProvidersSection cfg={cfg} setCfg={setCfg} upload={upload} />}
          {section === "results" && <ResultsSection cfg={cfg} setCfg={setCfg} upload={upload} />}
          {section === "skinscan" && <SkinScanSection cfg={cfg} setCfg={setCfg} slug={clinic.slug} defaultOn={clinic.demo} />}
          {section === "ask" && <AskSection cfg={cfg} setCfg={setCfg} upload={upload} api={api} say={say} slug={clinic.slug} clinicName={d.name} cover={d.hero_image_url} dirty={dirty} />}
          {section === "care" && <CareSection cfg={cfg} setCfg={setCfg} />}
          {section === "gifts" && <GiftsSection treatments={cfg.treatments.filter((t) => t.is_active)} api={api} say={say} upload={upload} uploadVoice={uploadVoice} clinicName={clinic.name} appIcon={d.app_icon_url || d.logo_url || null} primary={d.primary} />}
          {section === "oneoff" && <OffersView api={api} say={say} offersOn={offersOn} onOpenAutomated={() => setSection("gifts")} />}
          {section === "scans" && scans}
          {section === "automations" && <AutomationsSection api={api} say={say} brand={{ name: d.name, logoUrl: d.logo_url, primary: d.primary, heroUrl: d.hero_image_url, address: d.address || null }} />}
          {section === "rewards" && <RewardsView api={api} say={say} treatments={cfg.treatments.filter((t) => t.is_active)} />}
        </div>
      </div>

      <div className={`fixed inset-x-0 bottom-0 z-40 transition-transform duration-300 ${dirty ? "translate-y-0" : "translate-y-full"}`}>
        <div className="mx-auto mb-5 flex w-fit items-center gap-4 rounded-full bg-ink py-2.5 pl-6 pr-2.5 text-white shadow-2xl">
          <span className="text-[14.5px]">Unsaved changes</span>
          <button type="button" onClick={() => { const [b0, c0] = JSON.parse(base) as [BuilderData, Cfg]; setD(b0); setCfg(c0); }} className="h-10 rounded-full px-4 text-[14px] font-semibold text-white/75 hover:text-white">Discard</button>
          <button type="button" disabled={saving} onClick={save} className="h-10 rounded-full bg-white px-5 text-[14px] font-semibold text-ink">{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── shared pieces ───────────────────────── */

type Upload = (file: File, bucket: "business-heroes" | "business-logos", folder: string) => Promise<string | null>;
type UploadVoice = (file: Blob, ext: string) => Promise<string | null>;

/**
 * CP-279: a voice note on an automated offer. The clinic records one in the browser (or uploads a file);
 * patients get a play button under their gift card. Up to 60 seconds.
 */
function VoiceField({ url, onChange, upload, say }: { url: string | null; onChange: (u: string | null) => void; upload: UploadVoice; say: (t: string) => void }) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "recording" | "saving">("idle");
  const [secs, setSecs] = useState(0);
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const put = async (blob: Blob, ext: string) => {
    setState("saving");
    const u = await upload(blob, ext);
    if (u) onChange(u);
    setState("idle");
  };
  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { say("This browser can't record. Upload an audio file instead."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) window.clearInterval(timer.current);
        const mime = r.mimeType || type || "audio/webm";
        void put(new Blob(chunks.current, { type: mime.split(";")[0] }), mime.includes("mp4") ? "m4a" : "webm");
      };
      rec.current = r;
      r.start();
      setSecs(0);
      setState("recording");
      timer.current = window.setInterval(() => setSecs((x) => { if (x + 1 >= 60) r.state === "recording" && r.stop(); return x + 1; }), 1000);
    } catch { say("Microphone access was blocked. Allow it in the browser, or upload a file."); }
  };
  const stop = () => { if (rec.current?.state === "recording") rec.current.stop(); };
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 10_000_000) { say("That file is over 10 MB. Keep voice notes under a minute."); return; }
    void put(f, (f.name.split(".").pop() || "mp3").toLowerCase());
  };

  return (
    <div className="mt-4">
      <span className="mb-1.5 block text-[13px] font-semibold text-sub">Voice note <span className="font-normal text-faint">(optional)</span></span>
      <input ref={file} type="file" accept="audio/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex flex-wrap items-center gap-2 rounded-[18px] bg-page px-3 py-2.5">
        {state === "recording" ? <>
          <span className="flex items-center gap-2 text-[13.5px] font-semibold text-red-600"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />Recording 0:{String(secs).padStart(2, "0")}</span>
          <button type="button" onClick={stop} className="ml-auto h-9 rounded-full bg-ink px-4 text-[13px] font-semibold text-white">Stop</button>
        </> : state === "saving" ? (
          <span className="text-[13.5px] text-sub">Saving the voice note…</span>
        ) : url ? <>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls preload="metadata" src={url} className="h-9 min-w-0 flex-1" />
          <button type="button" onClick={start} className="h-9 rounded-full bg-white px-3.5 text-[13px] font-semibold ring-1 ring-line">Re-record</button>
          <button type="button" onClick={() => onChange(null)} className="h-9 rounded-full px-3 text-[13px] font-semibold text-red-600 hover:bg-white">Remove</button>
        </> : <>
          <span className="text-[13px] text-sub">Patients hear it when they open the gift. Up to a minute.</span>
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={start} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-white"><span className="h-2 w-2 rounded-full bg-red-500" />Record</button>
            <button type="button" onClick={() => file.current?.click()} className="h-9 rounded-full bg-white px-3.5 text-[13px] font-semibold ring-1 ring-line">Upload</button>
          </span>
        </>}
      </div>
    </div>
  );
}

function Panel({ title, sub, children, action }: { title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className={`rounded-[26px] bg-white p-6 ${shadow}`}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-[19px] font-semibold tracking-[-0.01em]">{title}</h2>{sub && <p className="mt-1 max-w-[62ch] text-[14px] text-sub">{sub}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-sub">{label}</span>{children}{hint && <span className="mt-1 block text-[12.5px] text-faint">{hint}</span>}</label>;
}
function Text({ value, onChange, placeholder, inputMode, area }: { value: string; onChange: (v: string) => void; placeholder?: string; inputMode?: "decimal" | "numeric" | "tel" | "url"; area?: boolean }) {
  return area
    ? <textarea className="field h-24 resize-none py-3" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    : <input className="field" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode} />;
}
function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={(e) => { e.stopPropagation(); onChange(!on); }} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-brand" : "bg-line"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.4rem]" : "left-0.5"}`} />
    </button>
  );
}
function Toggle({ on, onChange, title, sub }: { on: boolean; onChange: (v: boolean) => void; title: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[18px] bg-page px-4 py-3.5">
      <span><span className="block text-[14.5px] font-semibold">{title}</span>{sub && <span className="block text-[13px] text-sub">{sub}</span>}</span>
      <Switch on={on} onChange={onChange} label={title} />
    </div>
  );
}
function Segmented<T extends string>({ value, options, onChange }: { value: T | null; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-full bg-page p-1">
      {options.map((o) => <button key={o.id} type="button" onClick={() => onChange(o.id)} className={`h-9 rounded-full px-4 text-[13.5px] font-semibold ${value === o.id ? "bg-white text-ink shadow-card" : "text-sub"}`}>{o.label}</button>)}
    </div>
  );
}
function Photo({ url, fallback, onChange, upload, bucket = "business-heroes", folder, aspect = "aspect-[4/3]", label = "Add a photo", gray }: {
  url: string | null; onChange: (u: string | null) => void; upload: Upload; bucket?: "business-heroes" | "business-logos"; folder: string; aspect?: string; label?: string; gray?: boolean;
  /** Shown when nothing is uploaded (CP-262: an offer's ready-made card). "Remove" goes back to it. */
  fallback?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const shown = url || fallback || null;
  return (
    <div>
      <button type="button" onClick={() => ref.current?.click()} className={`relative block w-full overflow-hidden rounded-[18px] bg-page ${aspect}`}>
        {shown ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={shown} alt="" className={`h-full w-full object-cover ${gray ? "grayscale" : ""}`} />
          : <span className="grid h-full place-items-center px-3 text-center text-[13.5px] text-sub">{busy ? "Uploading…" : label}</span>}
        {shown && <span className="absolute bottom-2 right-2 rounded-full bg-white/90 px-3 py-1 text-[12px] font-semibold">{busy ? "Uploading…" : "Change"}</span>}
      </button>
      {url && <button type="button" onClick={() => onChange(null)} className="mt-1.5 text-[12.5px] text-faint hover:text-red-600">Remove</button>}
      <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setBusy(true); const u = await upload(f, bucket, folder); setBusy(false); if (u) onChange(u); }} />
    </div>
  );
}
function Row({ img, title, meta, on, onToggle, onClick, badge }: { img: string | null; title: string; meta: string; on: boolean; onToggle: (v: boolean) => void; onClick: () => void; badge?: string }) {
  return (
    <li>
      <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === "Enter") onClick(); }} className={`flex cursor-pointer items-center gap-4 px-4 py-3.5 transition hover:bg-page ${on ? "" : "opacity-55"}`}>
        {img ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="" className="h-12 w-12 shrink-0 rounded-[14px] object-cover" />
          : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-page text-[13px] font-semibold text-sub">{(title || "?").slice(0, 2).toUpperCase()}</span>}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2"><span className="truncate text-[15px] font-semibold">{title || "Untitled"}</span>{badge && <span className="rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-brand">{badge}</span>}</span>
          <span className="block truncate text-[13px] text-sub">{meta}</span>
        </span>
        <Switch on={on} onChange={onToggle} label="Shown in the app" />
      </div>
    </li>
  );
}
function AddBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="h-10 rounded-full bg-ink px-4 text-[14px] font-semibold text-white">{children}</button>;
}
function Lines({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  return <textarea className="field h-28 resize-none py-3" value={value.join("\n")} onChange={(e) => onChange(e.target.value.split("\n"))} onBlur={() => onChange(value.map((s) => s.trim()).filter(Boolean))} placeholder={placeholder} />;
}

/* ───────────────────────── Brand · Clinic ───────────────────────── */

function BrandSection({ d, set, upload }: { d: BuilderData; set: (p: Partial<BuilderData>) => void; upload: Upload }) {
  return (
    <Panel title="Brand" sub="How the clinic looks in the patient app. Only Atlas admins can change this, so every app stays on-brand.">
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Clinic name"><Text value={d.name} onChange={(v) => set({ name: v })} /></Field>
        <Field label="Brand colour" hint="Buttons, highlights and the progress bars.">
          <div className="flex items-center gap-3">
            <input type="color" value={d.primary} onChange={(e) => set({ primary: e.target.value })} className="h-[52px] w-16 cursor-pointer rounded-[14px] border border-line bg-white p-1" aria-label="Brand colour" />
            <input className="field" value={d.primary} onChange={(e) => set({ primary: e.target.value })} />
          </div>
        </Field>
        <Field label="Logo" hint="Wide logos look best. PNG with a clear background."><Photo url={d.logo_url} onChange={(u) => set({ logo_url: u })} upload={upload} bucket="business-logos" folder="logo" aspect="aspect-[3/1]" label="Add logo" /></Field>
        <Field label="App icon" hint="Square, used on the Home Screen."><div className="w-32"><Photo url={d.app_icon_url} onChange={(u) => set({ app_icon_url: u })} upload={upload} bucket="business-logos" folder="icon" aspect="aspect-square" label="Add icon" /></div></Field>
        <div className="md:col-span-2"><Field label="Home photo" hint="The big photo at the top of the app's Home."><Photo url={d.hero_image_url} onChange={(u) => set({ hero_image_url: u })} upload={upload} folder="hero" aspect="aspect-[16/7]" label="Add home photo" /></Field></div>
      </div>
    </Panel>
  );
}

function ClinicSection({ d, set }: { d: BuilderData; set: (p: Partial<BuilderData>) => void }) {
  return (
    <Panel title="Clinic details" sub="Shown on Home and used by the Call and Text buttons.">
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Phone"><Text value={d.phone} onChange={(v) => set({ phone: v })} inputMode="tel" placeholder="(805) 555-0142" /></Field>
        <Field label="Address"><Text value={d.address} onChange={(v) => set({ address: v })} placeholder="123 Main St, San Luis Obispo, CA" /></Field>
        <Field label="Google review link" hint="Patients earn points for a review."><Text value={d.google_review_url} onChange={(v) => set({ google_review_url: v })} inputMode="url" placeholder="https://g.page/r/…" /></Field>
        <Field label="Welcome line" hint="Optional short line for new patients."><Text value={d.welcome_message} onChange={(v) => set({ welcome_message: v })} placeholder={`Welcome to ${d.name || "our clinic"}! Your rewards start today.`} /></Field>
      </div>
    </Panel>
  );
}

/* ───────────────────────── Treatments ───────────────────────── */

function TreatmentsSection({ cfg, setCfg, upload }: { cfg: Cfg; setCfg: (c: Cfg) => void; upload: Upload }) {
  const [edit, setEdit] = useState<MedspaTreatment | null>(null);
  const list = cfg.treatments;
  const put = (t: MedspaTreatment) => setCfg({ ...cfg, treatments: list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t] });
  const blank = (): MedspaTreatment => ({ id: newId("tr"), name: "", category: "Injectables", recall_weeks: 12, duration_minutes: 30, price_cents: null, member_price_cents: null, description: "", aftercare: [], image_url: null, is_active: true, booking_url: null });
  return (
    <Panel title="Treatments" sub="Your menu. The recall window is how the desk knows who's due, and the aftercare shows in the app after a visit."
      action={<AddBtn onClick={() => setEdit(blank())}>Add treatment</AddBtn>}>
      {list.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-line px-6 py-8 text-center">
          <p className="text-[15px] font-semibold">No treatments yet</p>
          <p className="mt-1 text-[14px] text-sub">Start from a typical med spa menu, then edit names and prices.</p>
          <button type="button" onClick={() => setCfg({ ...cfg, treatments: MEDSPA_STARTER_TREATMENTS.map((s) => ({ ...s, id: newId("tr") })) })} className="mt-4 h-10 rounded-full bg-tint px-5 text-[14px] font-semibold text-brand">Load starter menu</button>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line">
          {list.map((t) => <Row key={t.id} img={t.image_url} title={t.name} on={t.is_active} onClick={() => setEdit({ ...t })} onToggle={(v) => put({ ...t, is_active: v })}
            meta={[t.category, t.duration_minutes > 0 ? `${t.duration_minutes} min` : "No length yet", price(t.price_cents), t.recall_weeks ? `due again in ${t.recall_weeks} wk` : "no recall"].join(" · ")} />)}
        </ul>
      )}
      {edit && (
        <Modal wide title={list.some((x) => x.id === edit.id) ? "Edit treatment" : "New treatment"} onClose={() => setEdit(null)}>
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <div className="space-y-4">
              <Field label="Name"><Text value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} placeholder="Neurotoxin" /></Field>
              <Field label="Category"><Segmented value={edit.category as typeof MEDSPA_CATEGORIES[number]} options={MEDSPA_CATEGORIES.map((c) => ({ id: c, label: c }))} onChange={(v) => setEdit({ ...edit, category: v })} /></Field>
            </div>
            <Field label="Photo"><Photo url={edit.image_url} onChange={(u) => setEdit({ ...edit, image_url: u })} upload={upload} folder="medspa/treatments" aspect="aspect-square" /></Field>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Price ($)"><Text value={dollars(edit.price_cents)} onChange={(v) => setEdit({ ...edit, price_cents: toCents(v) })} inputMode="decimal" placeholder="350" /></Field>
            <Field label="Member price ($)"><Text value={dollars(edit.member_price_cents)} onChange={(v) => setEdit({ ...edit, member_price_cents: toCents(v) })} inputMode="decimal" placeholder="Same" /></Field>
            <Field label="Minutes"><Text value={String(edit.duration_minutes || "")} onChange={(v) => setEdit({ ...edit, duration_minutes: parseInt(v.replace(/\D/g, "") || "0", 10) })} inputMode="numeric" /></Field>
            <Field label="Due again (weeks)"><Text value={edit.recall_weeks ? String(edit.recall_weeks) : ""} onChange={(v) => setEdit({ ...edit, recall_weeks: parseInt(v.replace(/\D/g, "") || "0", 10) || null })} inputMode="numeric" placeholder="None" /></Field>
          </div>
          <div className="mt-4 space-y-4">
            <Field label="Description"><Text area value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} placeholder="What it does and who it's for." /></Field>
            <div role="group" aria-label="What it's for"><span className="mb-1.5 block text-[13px] font-semibold text-sub">What it&apos;s for</span>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {AREAS.map((a) => {
                  const now = areasOf(edit), on = now.includes(a.id);
                  return (
                    <button key={a.id} type="button" aria-pressed={on} disabled={!on && now.length >= MAX_AREAS}
                      onClick={() => setEdit({ ...edit, areas: on ? now.filter((x) => x !== a.id) : [...now, a.id] })}
                      className={`flex flex-col items-center gap-1 rounded-[12px] px-1 py-2.5 text-[12.5px] transition disabled:opacity-40 ${on ? "bg-tint font-semibold ring-2 ring-inset ring-brand" : "bg-white ring-1 ring-line"}`}>
                      <AreaArt id={a.id} className="h-9 w-9" />{a.label}
                    </button>
                  );
                })}
              </div>
              {edit.areas && <button type="button" onClick={() => setEdit({ ...edit, areas: undefined })} className="mt-2 text-[13px] font-semibold text-brand">Pick from the name again</button>}
              <p className="mt-1 text-[12.5px] text-faint">{edit.areas ? `Up to ${MAX_AREAS}. Patients tap these pictures in the Shop to find it.` : "Picked from the name. Tap to choose your own."}</p>
            </div>
            <Field label="Aftercare (one per line)"><Lines value={edit.aftercare} onChange={(v) => setEdit({ ...edit, aftercare: v })} placeholder={"Stay upright for 4 hours\nSkip workouts today"} /></Field>
            <Field label="Booking link for this treatment" hint="Optional: its page on your booking system. Blank = your general booking link."><Text value={edit.booking_url ?? ""} onChange={(v) => setEdit({ ...edit, booking_url: v || null })} inputMode="url" placeholder="https://…" /></Field>
            {edit.booking_url && !cleanUrl(edit.booking_url) && <p className="text-[13px] text-red-600">That doesn&apos;t look like a web link.</p>}
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn-ink" disabled={!edit.name.trim()} onClick={() => { put({ ...edit, name: edit.name.trim(), aftercare: edit.aftercare.map((s) => s.trim()).filter(Boolean) }); setEdit(null); }}>Done</button>
            {list.some((x) => x.id === edit.id) && <button type="button" onClick={() => { setCfg({ ...cfg, treatments: list.filter((x) => x.id !== edit.id) }); setEdit(null); }} className="h-[52px] shrink-0 rounded-full px-5 text-[14px] font-semibold text-red-600">Delete</button>}
          </div>
        </Modal>
      )}
    </Panel>
  );
}

/* ───────────────────────── Memberships ───────────────────────── */

function PlansSection({ cfg, setCfg, upload }: { cfg: Cfg; setCfg: (c: Cfg) => void; upload: Upload }) {
  const [edit, setEdit] = useState<MedspaPlan | null>(null);
  const plans = cfg.memberships ?? [];
  const put = (p: MedspaPlan) => setCfg({ ...cfg, memberships: plans.some((x) => x.id === p.id) ? plans.map((x) => (x.id === p.id ? p : x)) : [...plans, p] });
  const blank = (): MedspaPlan => ({ id: newId("pl"), name: "", tagline: "", description: "", price_cents: 0, commitment_months: 0, image_url: null, benefits: [], included: [], join_bonus: "", featured: plans.length === 0, is_active: true });
  const treatments = cfg.treatments.filter((t) => t.is_active);
  return (
    <Panel title="Memberships" sub="The plans patients subscribe to in the app (paid monthly through your Stripe). Each plan lists its benefits and what's included every month."
      action={<AddBtn onClick={() => setEdit(blank())}>Add plan</AddBtn>}>
      {plans.length === 0 ? <p className="rounded-[20px] border border-dashed border-line px-6 py-8 text-center text-[14px] text-sub">No plans yet. Until you add one, the app shows your single membership.</p> : (
        <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line">
          {plans.map((p) => <Row key={p.id} img={p.image_url} title={p.name} on={p.is_active} badge={p.featured ? "Featured" : undefined} onClick={() => setEdit({ ...p })} onToggle={(v) => put({ ...p, is_active: v })}
            meta={[p.price_cents ? `$${p.price_cents / 100}/mo` : "No price yet", p.commitment_months ? `${p.commitment_months}-month minimum` : "Cancel anytime", `${p.included.length} included`].join(" · ")} />)}
        </ul>
      )}
      {edit && (
        <Modal wide title={plans.some((x) => x.id === edit.id) ? "Edit plan" : "New plan"} onClose={() => setEdit(null)}>
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <div className="space-y-4">
              <Field label="Plan name"><Text value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} placeholder="Glow Club" /></Field>
              <Field label="One-line tagline"><Text value={edit.tagline} onChange={(v) => setEdit({ ...edit, tagline: v })} placeholder="A facial every month" /></Field>
            </div>
            <Field label="Photo" hint="Shown black & white."><Photo url={edit.image_url} onChange={(u) => setEdit({ ...edit, image_url: u })} upload={upload} folder="medspa/plans" aspect="aspect-square" gray /></Field>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Field label="Monthly price ($)"><Text value={edit.price_cents ? String(edit.price_cents / 100) : ""} onChange={(v) => setEdit({ ...edit, price_cents: toCents(v) ?? 0 })} inputMode="decimal" placeholder="99" /></Field>
            <Field label="Minimum months"><Text value={edit.commitment_months ? String(edit.commitment_months) : ""} onChange={(v) => setEdit({ ...edit, commitment_months: parseInt(v.replace(/\D/g, "") || "0", 10) })} inputMode="numeric" placeholder="0 = cancel anytime" /></Field>
          </div>
          <div className="mt-4 space-y-4">
            <Field label="Description"><Text area value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} /></Field>
            <Field label="Benefits (one per line)"><Lines value={edit.benefits} onChange={(v) => setEdit({ ...edit, benefits: v })} placeholder={"Member pricing on every treatment\n10% off skincare"} /></Field>
            <Field label="Included every month" hint="Headings group items on the plan page, like &quot;Choose 1 of the following every 60 days&quot;.">
              <div className="space-y-2">
                {edit.included.map((it, i) => (
                  <div key={i} className="space-y-1.5 rounded-[14px] bg-page/60 p-2">
                  <div className="flex items-center gap-2">
                    <select className="field flex-1" value={it.treatment_id ?? ""} onChange={(e) => { const t = treatments.find((x) => x.id === e.target.value); setEdit({ ...edit, included: edit.included.map((x, j) => (j === i ? { ...x, treatment_id: t?.id ?? null, name: t?.name ?? x.name } : x)) }); }}>
                      {treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <input className="field w-20" inputMode="numeric" value={String(it.quantity)} onChange={(e) => setEdit({ ...edit, included: edit.included.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, parseInt(e.target.value.replace(/\D/g, "") || "1", 10)) } : x)) })} aria-label="Quantity" />
                    <select className="field w-32" value={it.unit} onChange={(e) => setEdit({ ...edit, included: edit.included.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)) })} aria-label="Unit">
                      {["session", "unit", "syringe", "mL", "credit"].map((u) => <option key={u}>{u}</option>)}
                    </select>
                    <button type="button" onClick={() => setEdit({ ...edit, included: edit.included.filter((_, j) => j !== i) })} className="px-2 text-[20px] text-faint hover:text-red-600" aria-label="Remove">×</button>
                  </div>
                  <input className="field h-9 text-[13px]" value={it.group ?? ""} placeholder="Heading (optional)" aria-label="Heading"
                    onChange={(e) => setEdit({ ...edit, included: edit.included.map((x, j) => (j === i ? { ...x, group: e.target.value || undefined } : x)) })} />
                  </div>
                ))}
                {treatments.length > 0 && <button type="button" onClick={() => setEdit({ ...edit, included: [...edit.included, { treatment_id: treatments[0].id, name: treatments[0].name, quantity: 1, unit: "session", note: "", ...(edit.included.at(-1)?.group ? { group: edit.included.at(-1)!.group } : {}) }] })} className="h-9 rounded-full bg-page px-4 text-[13.5px] font-semibold">Add included treatment</button>}
              </div>
            </Field>
            <Field label="Join bonus" hint="Small print under Subscribe."><Text value={edit.join_bonus} onChange={(v) => setEdit({ ...edit, join_bonus: v })} placeholder="Free skin consultation when you join" /></Field>
            <Toggle on={edit.featured} onChange={(v) => setEdit({ ...edit, featured: v })} title="Featured plan" sub="Shown first and highlighted" />
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn-ink" disabled={!edit.name.trim() || edit.price_cents <= 0} onClick={() => { put({ ...edit, name: edit.name.trim(), benefits: edit.benefits.map((s) => s.trim()).filter(Boolean) }); setEdit(null); }}>Done</button>
            {plans.some((x) => x.id === edit.id) && <button type="button" onClick={() => { setCfg({ ...cfg, memberships: plans.filter((x) => x.id !== edit.id) }); setEdit(null); }} className="h-[52px] shrink-0 rounded-full px-5 text-[14px] font-semibold text-red-600">Delete</button>}
          </div>
        </Modal>
      )}
    </Panel>
  );
}

/* ───────────────────────── Shop ───────────────────────── */

const KIND_LABEL: Record<MedspaShopItem["kind"], string> = { package: "Package", product: "Skincare", gift_card: "Gift card" };

/** CP-332: one question instead of two separate settings, so it is always clear which plan patients see. */
function PayPlanPanel({ cfg, setCfg }: { cfg: Cfg; setCfg: (c: Cfg) => void }) {
  const last = useRef<{ cherry_url: string; lender: FinancingMethod }>({ cherry_url: cfg.cherry_url ?? "", lender: cfg.shop.financing.affirm && !cfg.shop.financing.klarna ? "affirm" : "klarna" });
  if (cfg.cherry_url) last.current.cherry_url = cfg.cherry_url;
  const { plan } = payPlan(cfg);
  const lender = FINANCING_LIMITS[last.current.lender].label;
  const cherry = plan === "cherry" || plan === "both", card = plan === "lender" || plan === "both";
  const options: { id: PayPlan; label: string; note: string }[] = [
    { id: "cherry", label: "Cherry", note: "Best for treatments. Keep it if you already use it." },
    { id: "lender", label: lender, note: "For packages and products patients buy in the app." },
    { id: "both", label: `Cherry and ${lender}`, note: `Cherry for treatments, ${lender} at the Shop checkout.` },
    { id: "none", label: "No payment plans", note: "The Shop shows \"Book a consultation\" instead." },
  ];
  return (
    <Panel title="How do patients pay over time?" sub="Pick what your clinic really offers. You can change it any time.">
      <div role="radiogroup" aria-label="How do patients pay over time?" className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={plan === o.id} onClick={() => setCfg(withPayPlan(cfg, o.id, last.current))}
            className={`rounded-[14px] px-4 py-3 text-left ring-2 ${plan === o.id ? "bg-white ring-ink" : "bg-page ring-transparent"}`}>
            <span className="block text-[14.5px] font-semibold">{o.label}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-sub">{o.note}</span>
          </button>
        ))}
      </div>
      {cherry && (
        <div className="mt-4">
          <Field label="Your Cherry link" hint="From your Cherry account, for example pay.withcherry.com/clinic-name.">
            <Text value={cfg.cherry_url ?? ""} onChange={(v) => { last.current.cherry_url = v; setCfg({ ...cfg, cherry_url: v, pay_plan: plan ?? "cherry" }); }} inputMode="url" placeholder="https://pay.withcherry.com/…" />
          </Field>
          {cherryLink(cfg)
            ? <p className="mt-2 text-[13px] text-sub">Patients see it on Home, in the Shop and on every treatment. They fill in the application themselves: in California, staff can&apos;t complete any part of it (B&amp;P Code 654.3).</p>
            : <p className={`mt-2 text-[13px] ${cfg.cherry_url?.trim() ? "text-red-600" : "text-amber-800"}`}>{cfg.cherry_url?.trim() ? "Use your own link on withcherry.com." : "Add your link to finish."} Until then patients don&apos;t see Cherry.</p>}
        </div>
      )}
      {card && (cfg.shop.enabled && cfg.shop.pay_mode === "stripe"
        ? <p className="mt-3 text-[13px] text-sub">Also switch {lender} on in your Stripe dashboard, under Payment methods.</p>
        : <p className="mt-3 text-[13px] text-amber-800">{lender} only works when the Shop is on and patients pay in the app. Set both below.</p>)}
    </Panel>
  );
}

function ShopSection({ cfg, setCfg, upload }: { cfg: Cfg; setCfg: (c: Cfg) => void; upload: Upload }) {
  const [edit, setEdit] = useState<MedspaShopItem | null>(null);
  const shop = cfg.shop;
  const setShop = (p: Partial<MedspaConfig["shop"]>) => setCfg({ ...cfg, shop: { ...shop, ...p } });
  const put = (it: MedspaShopItem) => setShop({ items: shop.items.some((x) => x.id === it.id) ? shop.items.map((x) => (x.id === it.id ? it : x)) : [...shop.items, it] });
  const blank = (kind: MedspaShopItem["kind"]): MedspaShopItem => ({ id: newId("sh"), kind, name: kind === "gift_card" ? "Gift card" : "", description: "", price_cents: null, member_price_cents: null, image_url: null, treatment_id: null, sessions: kind === "package" ? 3 : null, amounts: kind === "gift_card" ? [5000, 10000, 25000] : [], pickup_note: kind === "product" ? "Ready at the front desk on your next visit." : "", featured: false, is_active: true });
  const unpriced = shop.items.filter((i) => i.is_active && (i.kind === "gift_card" ? i.amounts.length === 0 : !i.price_cents)).length;
  return (
    <>
      <PayPlanPanel cfg={cfg} setCfg={setCfg} />
      <Panel title="Shop" sub="Packages, skincare and gift cards patients buy in the app. Packages track sessions at the desk; gift cards get a code.">
        <div className="space-y-3">
          <Toggle on={shop.enabled} onChange={(v) => setShop({ enabled: v })} title="Show the Shop" sub="Off = patients only see memberships and treatments" />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="How patients pay" hint={shop.pay_mode === "stripe" ? "Card, Apple Pay, Google Pay through your Stripe. Falls back to the desk if Stripe isn't connected." : "Orders are reserved; staff take payment at the desk."}>
              <Segmented value={shop.pay_mode} options={[{ id: "stripe", label: "In the app" }, { id: "in_person", label: "At the desk" }]} onChange={(v) => setShop({ pay_mode: v })} />
            </Field>
          </div>
          <Field label="Line under the Shop title"><Text value={shop.intro} onChange={(v) => setShop({ intro: v })} /></Field>
        </div>
      </Panel>
      <Panel title="Items" sub={unpriced ? `${unpriced} item${unpriced === 1 ? " has" : "s have"} no price yet: patients see "Ask about this" until you add one.` : "Tap an item to edit it."}
        action={<div className="flex gap-2">{(["package", "product", "gift_card"] as const).map((k) => <button key={k} type="button" onClick={() => setEdit(blank(k))} className="h-10 rounded-full bg-page px-4 text-[13.5px] font-semibold">+ {KIND_LABEL[k]}</button>)}</div>}>
        {shop.items.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-line px-6 py-8 text-center">
            <p className="text-[14px] text-sub">No items yet.</p>
            <button type="button" onClick={() => setShop({ items: MEDSPA_STARTER_SHOP.map((s) => ({ ...s, id: newId("sh") })) })} className="mt-3 h-10 rounded-full bg-tint px-5 text-[14px] font-semibold text-brand">Load starter items</button>
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line">
            {shop.items.map((it) => <Row key={it.id} img={it.image_url} title={it.name} on={it.is_active} badge={it.featured ? "On Home" : undefined} onClick={() => setEdit({ ...it })} onToggle={(v) => put({ ...it, is_active: v })}
              meta={[KIND_LABEL[it.kind], it.kind === "gift_card" ? it.amounts.map((a) => `$${a / 100}`).join(" / ") || "No amounts" : price(it.price_cents), it.sessions ? `${it.sessions} sessions` : ""].filter(Boolean).join(" · ")} />)}
          </ul>
        )}
      </Panel>
      {edit && (
        <Modal wide title={`${shop.items.some((x) => x.id === edit.id) ? "Edit" : "New"} ${KIND_LABEL[edit.kind].toLowerCase()}`} onClose={() => setEdit(null)}>
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <div className="space-y-4">
              <Field label="Name"><Text value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} placeholder={edit.kind === "package" ? "HydraFacial, 3 sessions" : "Daily SPF 50"} /></Field>
              <Field label="Description"><Text area value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} /></Field>
            </div>
            <Field label="Photo"><Photo url={edit.image_url} onChange={(u) => setEdit({ ...edit, image_url: u })} upload={upload} folder="medspa/shop" aspect="aspect-square" /></Field>
          </div>
          {edit.kind === "gift_card" ? (
            <div className="mt-4"><Field label="Amounts ($, comma separated)"><Text value={edit.amounts.map((a) => a / 100).join(", ")} onChange={(v) => setEdit({ ...edit, amounts: v.split(",").map((x) => toCents(x)).filter((x): x is number => !!x && x > 0) })} placeholder="50, 100, 250" /></Field></div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Price ($)"><Text value={dollars(edit.price_cents)} onChange={(v) => setEdit({ ...edit, price_cents: toCents(v) })} inputMode="decimal" /></Field>
              <Field label="Member price ($)"><Text value={dollars(edit.member_price_cents)} onChange={(v) => setEdit({ ...edit, member_price_cents: toCents(v) })} inputMode="decimal" placeholder="Same" /></Field>
              {edit.kind === "package" && <Field label="Sessions"><Text value={String(edit.sessions ?? "")} onChange={(v) => setEdit({ ...edit, sessions: parseInt(v.replace(/\D/g, "") || "0", 10) || null })} inputMode="numeric" /></Field>}
            </div>
          )}
          <div className="mt-4 space-y-3">
            {edit.kind === "package" && cfg.treatments.length > 0 && (
              <Field label="Treatment" hint="Lets the desk use a session when it logs this treatment.">
                <select className="field" value={edit.treatment_id ?? ""} onChange={(e) => setEdit({ ...edit, treatment_id: e.target.value || null })}>
                  <option value="">Any treatment</option>{cfg.treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
            )}
            {edit.kind === "product" && <Field label="Pickup note"><Text value={edit.pickup_note} onChange={(v) => setEdit({ ...edit, pickup_note: v })} /></Field>}
            <Toggle on={edit.featured} onChange={(v) => setEdit({ ...edit, featured: v })} title="Show on Home" />
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn-ink" disabled={!edit.name.trim()} onClick={() => { put({ ...edit, name: edit.name.trim() }); setEdit(null); }}>Done</button>
            {shop.items.some((x) => x.id === edit.id) && <button type="button" onClick={() => { setShop({ items: shop.items.filter((x) => x.id !== edit.id) }); setEdit(null); }} className="h-[52px] shrink-0 rounded-full px-5 text-[14px] font-semibold text-red-600">Delete</button>}
          </div>
        </Modal>
      )}
    </>
  );
}

/* ───────────────────────── Booking ───────────────────────── */

function BookingSection({ cfg, setCfg }: { cfg: Cfg; setCfg: (c: Cfg) => void }) {
  const b = cfg.booking;
  const setB = (p: Partial<MedspaConfig["booking"]>) => setCfg({ ...cfg, booking: { ...b, ...p } });
  const linked = cfg.treatments.filter((t) => t.is_active && cleanUrl(t.booking_url)).length;
  const METHODS: { id: BookingMethod; hint: string }[] = [
    { id: "online", hint: "Your booking system" }, { id: "text", hint: "Opens Messages" }, { id: "whatsapp", hint: "Opens WhatsApp" }, { id: "call", hint: "Calls the clinic" },
  ];
  return (
    <Panel title="Booking" sub="Pick the one way patients book. Every Book button in the app, and the booking step after a purchase, uses it.">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {METHODS.map(({ id, hint }) => (
          <button key={id} type="button" onClick={() => setB({ method: id })} className={`rounded-[20px] p-4 text-left transition ${b.method === id ? "bg-ink text-white" : "bg-page hover:bg-line/60"}`}>
            <b className="block text-[15px]">{BOOKING_METHOD_LABEL[id]}</b><span className={`text-[13px] ${b.method === id ? "text-white/70" : "text-sub"}`}>{hint}</span>
          </button>
        ))}
      </div>
      {!b.method && <p className="mt-3 text-[13.5px] text-amber-700">Not chosen yet: patients see every option you&apos;ve filled in.</p>}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {(b.method === "online" || !b.method) && <div className="md:col-span-2"><Field label="Booking link" hint={`${linked} treatment${linked === 1 ? " has" : "s have"} their own link (set in Treatments); the rest use this one.`}><Text value={b.default_url} onChange={(v) => setB({ default_url: v })} inputMode="url" placeholder="https://your-booking-site.com" /></Field></div>}
        <Field label="Booking phone" hint="Blank = the clinic phone. Also the fallback if your method isn't set up."><Text value={b.phone} onChange={(v) => setB({ phone: v })} inputMode="tel" /></Field>
        {(b.method === "whatsapp" || !b.method) && <Field label="WhatsApp number" hint="Country code first, digits only."><Text value={b.whatsapp} onChange={(v) => setB({ whatsapp: v })} inputMode="tel" placeholder="18055550142" /></Field>}
        {(b.method === "text" || b.method === "whatsapp" || !b.method) && <div className="md:col-span-2"><Field label="Pre-filled message" hint="{treatment} and {practice} are filled in."><Text value={b.message} onChange={(v) => setB({ message: v })} /></Field></div>}
      </div>
    </Panel>
  );
}

/* ───────────────────────── Providers ───────────────────────── */

type Provider = MedspaConfig["providers"][number];

export function ProvidersSection({ cfg, setCfg, upload }: { cfg: Cfg; setCfg: (c: Cfg) => void; upload: Upload }) {
  const [edit, setEdit] = useState<Provider | null>(null);
  const list = cfg.providers;
  const put = (p: Provider) => setCfg({ ...cfg, providers: list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p] });
  const name = (id: string) => cfg.treatments.find((t) => t.id === id)?.name;
  return (
    <Panel title="Providers" sub="Who performs treatments. Shown on treatment pages, and the desk picks one when it logs a visit."
      action={<AddBtn onClick={() => setEdit({ id: newId("pr"), name: "", title: "", bio: "", photo_url: null, treatment_ids: [], is_active: true })}>Add provider</AddBtn>}>
      <div className="mb-4"><Toggle on={cfg.pick_provider} onChange={(v) => setCfg({ ...cfg, pick_provider: v })} title="Let patients choose a provider" sub="Shown as a preference when they book" /></div>
      {list.length === 0 ? <p className="rounded-[20px] border border-dashed border-line px-6 py-8 text-center text-[14px] text-sub">No providers yet.</p> : (
        <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line">
          {list.map((p) => <Row key={p.id} img={p.photo_url} title={p.name} on={p.is_active} onClick={() => setEdit({ ...p })} onToggle={(v) => put({ ...p, is_active: v })}
            meta={[p.title, p.treatment_ids.length ? p.treatment_ids.map(name).filter(Boolean).slice(0, 3).join(", ") + (p.treatment_ids.length > 3 ? "…" : "") : "All treatments"].filter(Boolean).join(" · ")} />)}
        </ul>
      )}
      {edit && (
        <Modal wide title={list.some((x) => x.id === edit.id) ? "Edit provider" : "New provider"} onClose={() => setEdit(null)}>
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <div className="space-y-4">
              <Field label="Name"><Text value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} placeholder="Dr. Jane Smith" /></Field>
              <Field label="Title"><Text value={edit.title} onChange={(v) => setEdit({ ...edit, title: v })} placeholder="Nurse injector, RN" /></Field>
            </div>
            <Field label="Photo"><Photo url={edit.photo_url} onChange={(u) => setEdit({ ...edit, photo_url: u })} upload={upload} folder="medspa/providers" aspect="aspect-square" /></Field>
          </div>
          <div className="mt-4 space-y-4">
            <Field label="Short bio"><Text area value={edit.bio} onChange={(v) => setEdit({ ...edit, bio: v })} /></Field>
            <Field label="Treatments they do" hint="None selected = all treatments.">
              <div className="flex flex-wrap gap-2">
                {cfg.treatments.map((t) => {
                  const on = edit.treatment_ids.includes(t.id);
                  return <button key={t.id} type="button" onClick={() => setEdit({ ...edit, treatment_ids: on ? edit.treatment_ids.filter((x) => x !== t.id) : [...edit.treatment_ids, t.id] })}
                    className={`rounded-full px-3.5 py-2 text-[13.5px] font-medium ${on ? "bg-ink text-white" : "bg-page"}`}>{t.name}</button>;
                })}
              </div>
            </Field>
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn-ink" disabled={!edit.name.trim()} onClick={() => { put({ ...edit, name: edit.name.trim() }); setEdit(null); }}>Done</button>
            {list.some((x) => x.id === edit.id) && <button type="button" onClick={() => { setCfg({ ...cfg, providers: list.filter((x) => x.id !== edit.id) }); setEdit(null); }} className="h-[52px] shrink-0 rounded-full px-5 text-[14px] font-semibold text-red-600">Delete</button>}
          </div>
        </Modal>
      )}
    </Panel>
  );
}

/* ───────────────────────── Results ───────────────────────── */

type Result = MedspaConfig["gallery"][number];

export function ResultsSection({ cfg, setCfg, upload }: { cfg: Cfg; setCfg: (c: Cfg) => void; upload: Upload }) {
  const [edit, setEdit] = useState<Result | null>(null);
  const list = cfg.gallery;
  const put = (g: Result) => setCfg({ ...cfg, gallery: list.some((x) => x.id === g.id) ? list.map((x) => (x.id === g.id ? g : x)) : [...list, g] });
  const missing = list.filter((g) => !g.consent).length;
  return (
    <Panel title="Results" sub="Before & after photos on Home and treatment pages. Only photos with the patient's written consent are shown."
      action={<AddBtn onClick={() => setEdit({ id: newId("ga"), title: "", treatment_id: cfg.treatments[0]?.id ?? null, before_url: null, after_url: null, caption: "", consent: false })}>Add result</AddBtn>}>
      {missing > 0 && <p className="mb-4 rounded-[16px] bg-amber-50 px-4 py-3 text-[13.5px] text-amber-800">{missing} result{missing === 1 ? " is" : "s are"} hidden until consent is confirmed.</p>}
      {list.length === 0 ? <p className="rounded-[20px] border border-dashed border-line px-6 py-8 text-center text-[14px] text-sub">No results yet.</p> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((g) => (
            <button key={g.id} type="button" onClick={() => setEdit({ ...g })} className={`overflow-hidden rounded-[20px] border border-line text-left transition hover:shadow-card ${g.consent ? "" : "opacity-60"}`}>
              <div className="grid grid-cols-2 gap-px bg-line">
                {[g.before_url, g.after_url].map((u, i) => (
                  <div key={i} className="relative aspect-square bg-page">
                    {u ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={u} alt="" className="h-full w-full object-cover" /> : null}
                    <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold">{i ? "After" : "Before"}</span>
                  </div>
                ))}
              </div>
              <div className="p-3.5"><p className="truncate text-[14.5px] font-semibold">{g.title || cfg.treatments.find((t) => t.id === g.treatment_id)?.name || "Untitled"}</p><p className="text-[12.5px] text-sub">{g.consent ? "Consent on file" : "Hidden: no consent"}</p></div>
            </button>
          ))}
        </div>
      )}
      {edit && (
        <Modal wide title={list.some((x) => x.id === edit.id) ? "Edit result" : "New result"} onClose={() => setEdit(null)}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Before"><Photo url={edit.before_url} onChange={(u) => setEdit({ ...edit, before_url: u })} upload={upload} folder="medspa/gallery" aspect="aspect-square" /></Field>
            <Field label="After"><Photo url={edit.after_url} onChange={(u) => setEdit({ ...edit, after_url: u })} upload={upload} folder="medspa/gallery" aspect="aspect-square" /></Field>
          </div>
          <div className="mt-4 space-y-4">
            <Field label="Treatment">
              <select className="field" value={edit.treatment_id ?? ""} onChange={(e) => setEdit({ ...edit, treatment_id: e.target.value || null })}>
                <option value="">None</option>{cfg.treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Title (optional)"><Text value={edit.title} onChange={(v) => setEdit({ ...edit, title: v })} placeholder="Lip filler, 1 syringe" /></Field>
            <Field label="Caption (optional)"><Text value={edit.caption} onChange={(v) => setEdit({ ...edit, caption: v })} placeholder="Two weeks after" /></Field>
            <Toggle on={edit.consent} onChange={(v) => setEdit({ ...edit, consent: v })} title="Patient consent on file" sub="Required before it shows in the app" />
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn-ink" disabled={!edit.before_url || !edit.after_url} onClick={() => { put(edit); setEdit(null); }}>Done</button>
            {list.some((x) => x.id === edit.id) && <button type="button" onClick={() => { setCfg({ ...cfg, gallery: list.filter((x) => x.id !== edit.id) }); setEdit(null); }} className="h-[52px] shrink-0 rounded-full px-5 text-[14px] font-semibold text-red-600">Delete</button>}
          </div>
        </Modal>
      )}
    </Panel>
  );
}

/* ───────────────────────── Care (recall, credits, history) ───────────────────────── */

/** CP-241: the AI skin scan on Home → Educate yourself (Perfect Corp analysis + preview). */
function SkinScanSection({ cfg, setCfg, slug, defaultOn }: { cfg: Cfg; setCfg: (c: Cfg) => void; slug: string; defaultOn: boolean }) {
  const on = cfg.skin_scan?.enabled ?? defaultOn;
  return (
    <Panel title="AI skin scan" sub="Patients take a selfie and get a skin score, a map of 12 skin markers, a preview of their results, and the treatments on your menu that fit them. It sits on Home under Educate yourself."
      action={<a href={`/${slug}/skin-scan`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-full bg-page px-4 text-[13.5px] font-semibold">Try it</a>}>
      <div className="space-y-4">
        <Toggle on={on} onChange={(v) => setCfg({ ...cfg, skin_scan: { enabled: v } })} title="Show the skin scan in your app" sub={on ? "On: patients see it on Home under Educate yourself." : "Off: hidden from patients."} />
        <ul className="grid gap-3 md:grid-cols-3">
          {[["Leads with context", "Saved scans land in Skin scans on the desk with each patient's weakest areas."], ["Your menu, matched", "Recommendations come only from treatments you offer."], ["Private by design", "Photos go to the analysis and are never stored. Only scores are saved."]].map(([t, d]) => (
            <li key={t} className="rounded-[18px] bg-page px-4 py-3.5"><p className="text-[14px] font-semibold">{t}</p><p className="mt-0.5 text-[13px] leading-snug text-sub">{d}</p></li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/** CP-342: the Ask tab. What patients see at the top of it, and the switch (kept in the database, never in this config). */
const ASK_NEEDS: Record<string, string> = { photo: "Add a photo below.", phone: "Add your phone number in Settings → Clinic details, for anything urgent.", menu: "Add at least one treatment in Products." };
function AskSection({ cfg, setCfg, upload, api, say, slug, clinicName, cover, dirty }: { cfg: Cfg; setCfg: (c: Cfg) => void; upload: Upload; api: DeskApi; say: (t: string) => void; slug: string; clinicName: string; cover: string | null; dirty: boolean }) {
  const a: MedspaAsk = { ...DEFAULT_MEDSPA_ASK, ...(cfg.ask ?? {}) };
  const set = (p: Partial<MedspaAsk>) => setCfg({ ...cfg, ask: { ...a, ...p } });
  const [state, setState] = useState<AskState | null>(null);
  const [busy, setBusy] = useState(false);
  // Read again after each save: a photo or menu that was missing may be there now.
  useEffect(() => { if (!dirty) api.askState().then(setState).catch(() => setState(null)); }, [api, dirty]);
  const flip = async (on: boolean) => {
    if (on && dirty) { say("Save your changes first, then turn Ask on."); return; }
    setBusy(true);
    try { setState(await api.setAsk(on)); say(on ? "Ask is on in your app" : "Ask is off. The Scan tab is back."); } catch (e) { say((e as Error).message); }
    setBusy(false);
  };
  const photo = a.photo_url || cover;
  return (
    <>
      <Panel title="Ask" sub="Patients ask about treatments, prices and booking. An AI assistant answers from your menu and always says it's an AI. Anything about their health goes to your team in Messages."
        action={<a href={`/${slug}/ask`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-full bg-page px-4 text-[13.5px] font-semibold">See it</a>}>
        {!state ? <p className="text-[14px] text-sub">Loading…</p> : (
          <div className={busy ? "pointer-events-none opacity-60" : ""}>
            <Toggle on={state.enabled} onChange={flip} title="Show Ask in your app" sub={state.enabled ? "On: it has the middle tab, and the check-in code is in Profile." : "Off: the middle tab is Scan."} />
          </div>
        )}
        {!!state?.missing.length && (
          <ul className="mt-3 space-y-1 text-[13.5px] text-sub">{state.missing.map((m) => <li key={m} className="flex gap-2"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{ASK_NEEDS[m] ?? m}</li>)}</ul>
        )}
      </Panel>
      <Panel title="Who welcomes patients" sub="A real photo of the owner or someone on your team, with their OK. They only welcome patients: the AI answers as Atlas or with no face, and theirs shows only next to messages they wrote.">
        <div className="grid gap-6 md:grid-cols-[1fr_250px]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name"><Text value={a.name} onChange={(v) => set({ name: v.slice(0, 40) })} placeholder="Dana" /></Field>
              <Field label="Title"><Text value={a.title} onChange={(v) => set({ title: v.slice(0, 60) })} placeholder="Owner" /></Field>
            </div>
            <div className="max-w-[220px]"><span className="mb-1.5 block text-[13px] font-semibold text-sub">Photo</span><Photo url={a.photo_url} onChange={(u) => set({ photo_url: u })} upload={upload} folder="ask" aspect="aspect-[4/5]" label="Add a photo" /></div>
            <Field label="Greeting (optional)" hint="Leave it empty to welcome patients to your clinic by name."><Text value={a.greeting} onChange={(v) => set({ greeting: v.slice(0, 80) })} placeholder={askHeading({ ...a, greeting: "" }, clinicName)} /></Field>
            <Toggle on={a.mascot} onChange={(v) => set({ mascot: v })} title="Show Atlas, the astronaut" sub={a.mascot ? "He's the face of the AI assistant, so nobody thinks they're writing to a person." : "The AI assistant has no face. It's still labeled as an AI."} />
            <Field label="Questions to start with (optional)" hint="One per line, up to 4. Empty: picked from your menu."><Lines value={a.starters} onChange={(v) => set({ starters: v.slice(0, 4).map((q) => q.slice(0, 60)) })} placeholder={"What helps dark spots?\nHow much is Botox?"} /></Field>
            <Field label="How soon you reply (optional)" hint={a.reply_time.trim() ? `Patients see: They usually reply ${a.reply_time.trim().replace(/\.$/, "")}.` : "For example: within a few hours. Only promise what your team keeps."}><Text value={a.reply_time} onChange={(v) => set({ reply_time: v.slice(0, 60) })} placeholder="within a few hours" /></Field>
          </div>
          <div aria-hidden className="h-fit overflow-hidden rounded-[30px] border-[6px] border-ink bg-white">
            <div className="relative mx-2.5 mt-5 h-[200px] overflow-hidden rounded-[18px] bg-page">{photo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={photo} alt="" className="h-full w-full object-cover" style={{ objectPosition: "50% 30%" }} />}{a.photo_url && a.name.trim() && <p className="absolute bottom-2 left-2 rounded-full bg-white px-2.5 py-1 text-[11px] text-sub"><b className="font-semibold text-ink">{a.name.trim()}</b> {a.title}</p>}</div>
            <div className="px-4 pb-5 pt-3">
              <p className="text-[18px] font-semibold leading-tight tracking-[-0.02em]">{askHeading(a, clinicName)}</p>
              <p className="mt-1 text-[12px] text-sub">Instant answers from our AI assistant</p>
              <p className={`mt-3 flex h-9 items-center gap-2 rounded-full text-[12px] text-sub ring-1 ring-line ${a.mascot ? "px-2" : "px-3.5"}`}>{a.mascot && <AtlasHead size={26} still />}{a.mascot ? "Ask Atlas a question" : "Ask a question"}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{(a.starters.some((q) => q.trim()) ? a.starters.filter((q) => q.trim()) : ["Any openings this week?"]).map((q, i) => <span key={i} className="rounded-full bg-tint px-2.5 py-1 text-[11px] font-semibold text-brand">{q}</span>)}</div>
            </div>
          </div>
        </div>
      </Panel>
    </>
  );
}

export function CareSection({ cfg, setCfg }: { cfg: Cfg; setCfg: (c: Cfg) => void }) {
  const r = cfg.recall, c = cfg.credits;
  const setR = (p: Partial<MedspaConfig["recall"]>) => setCfg({ ...cfg, recall: { ...r, ...p } });
  const setC = (p: Partial<MedspaConfig["credits"]>) => setCfg({ ...cfg, credits: { ...c, ...p } });
  const sample = cfg.treatments.find((t) => t.recall_weeks)?.name ?? "Neurotoxin";
  const fill = (t: string) => t.replaceAll("{first_name}", "Sofia").replaceAll("{treatment}", sample).replaceAll("{practice}", "your clinic").replaceAll("{due_date}", "Nov 12").replaceAll("{incentive}", r.incentive).trim();
  return (
    <>
      <Panel title="Recall reminders" sub="When a treatment's results start to fade, patients get a nudge to book. Each treatment's 'due again' weeks decide when.">
        <div className="space-y-4">
          <EngineGate badge="right"><Toggle on={r.enabled} onChange={(v) => setR({ enabled: v })} title="Send recall reminders" /></EngineGate>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="First reminder (days before due)"><Text value={String(r.lead_days)} onChange={(v) => setR({ lead_days: parseInt(v.replace(/\D/g, "") || "0", 10) })} inputMode="numeric" /></Field>
            <Field label="Follow-up (days after due)"><Text value={String(r.followup_days)} onChange={(v) => setR({ followup_days: parseInt(v.replace(/\D/g, "") || "0", 10) })} inputMode="numeric" /></Field>
            <Field label="Send by" hint={r.channel !== "push" ? "Texts need SMS set up for this clinic." : undefined}>
              <Segmented value={r.channel} options={[{ id: "push", label: "Push" }, { id: "sms", label: "Text" }, { id: "both", label: "Both" }]} onChange={(v) => setR({ channel: v })} />
            </Field>
          </div>
          <Field label="Reminder message" hint="{first_name} {treatment} {due_date} {incentive} are filled in."><Text area value={r.message_due} onChange={(v) => setR({ message_due: v })} /></Field>
          <Field label="Follow-up message"><Text area value={r.message_followup} onChange={(v) => setR({ message_followup: v })} /></Field>
          <Field label="Incentive (optional)" hint="Added where {incentive} appears."><Text value={r.incentive} onChange={(v) => setR({ incentive: v })} placeholder="Book this week for 100 bonus points." /></Field>
          <div className="rounded-[18px] bg-page p-4">
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Preview</p>
            <p className="mt-1.5 text-[14.5px]">{fill(r.message_due)}</p>
          </div>
        </div>
      </Panel>
      <Panel title="Membership credits" sub="Optional: members bank a monthly credit toward treatments. The balance shows in the app.">
        <div className="space-y-4">
          <Toggle on={c.enabled} onChange={(v) => setC({ enabled: v })} title="Bank monthly credits" />
          {c.enabled && (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Monthly credit ($)"><Text value={dollars(c.monthly_credit_cents)} onChange={(v) => setC({ monthly_credit_cents: toCents(v) ?? 0 })} inputMode="decimal" /></Field>
              <Field label="Months that roll over" hint="0 = use it or lose it"><Text value={String(c.rollover_months)} onChange={(v) => setC({ rollover_months: parseInt(v.replace(/\D/g, "") || "0", 10) })} inputMode="numeric" /></Field>
              <div className="md:col-span-2"><Field label="Note under the balance"><Text value={c.note} onChange={(v) => setC({ note: v })} /></Field></div>
            </div>
          )}
        </div>
      </Panel>
      <Panel title="My care" sub="The patient's treatment history and aftercare in the app.">
        <div className="space-y-4">
          <Toggle on={cfg.show_history} onChange={(v) => setCfg({ ...cfg, show_history: v })} title="Show treatment history and aftercare" />
          <Field label="Before their first visit"><Text value={cfg.welcome_note} onChange={(v) => setCfg({ ...cfg, welcome_note: v })} /></Field>
        </div>
      </Panel>
    </>
  );
}

/* ───────────────────────── Gifts (automated offers) ───────────────────────── */

const WHEN: Record<GiftOffer["trigger_type"], string> = { signup: "When they join", birthday: "Birthday week", anniversary: "Yearly, from the day they joined", inactivity: "After time away", date: "On a date each year" };
const choiceLine = (c: GiftChoice, rewards: RewardRow[]) => giftChoiceLabel(c, rewards.find((r) => r.id === c.gift_reward_id)?.name);
const giftLine = (g: GiftOffer, rewards: RewardRow[]): string =>
  g.gifts ? g.gifts.map((c) => choiceLine(c, rewards)).join(" or ") :
  g.discount_type === "reward" ? (rewards.find((r) => r.id === g.gift_reward_id)?.name ?? "A reward")
  : g.discount_type === "points_bonus" ? `+${g.discount_value ?? 0} points`
  : g.discount_type === "percent" ? `${g.discount_value ?? 0}% off` : g.discount_type === "flat_cents" ? `$${(g.discount_value ?? 0) / 100} off` : "A message, no gift";

// CP-262: sample patients for the preview. The tag on the patient's gift carries their own name.
const SAMPLE_NAMES = ["Sarah", "Emma", "Olivia", "Mia"];

export function GiftsSection({ treatments = [], api, say, upload, uploadVoice, clinicName, appIcon, primary }: { treatments?: MedspaTreatment[]; api: DeskApi; say: (t: string) => void; upload: Upload; uploadVoice?: UploadVoice; clinicName: string; appIcon?: string | null; primary?: string }) {
  const [rows, setRows] = useState<GiftOffer[] | null>(null);
  const [rewards, setRewards] = useState<RewardRow[]>([]);
  const [edit, setEdit] = useState<GiftOffer | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [beat, setBeat] = useState(0); // each beat drops the push in again, for the next sample patient
  const [perf, setPerf] = useState(false); // CP-279: the selected offer's Performance panel
  const locked = useEngineLocked(); // preview desk: the offers can be read and edited, never switched on
  const load = () => { api.giftOffers().then(setRows).catch((e) => { say((e as Error).message); setRows([]); }); };
  useEffect(() => { load(); api.rewardsList().then((r) => setRewards(r.filter((x) => x.is_active))).catch(() => {}); }, [api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = window.setInterval(() => setBeat((b) => b + 1), 4800); return () => window.clearInterval(t); }, []);
  // CP-262: every occasion comes with its own card. Saving one without a photo stores that card,
  // so the patient app, the push and the inbox all show it, not just this screen.
  const withArt = (g: GiftOffer): GiftOffer => (g.custom_image_url || g.default_image_url ? g : { ...g, custom_image_url: offerArtUrl(g.slug) });
  const save = async (g: GiftOffer, msg: string) => { setBusy(true); try { await api.saveGiftOffer(withArt(g)); say(msg); setEdit(null); load(); } catch (e) { say((e as Error).message); } setBusy(false); };
  const current = rows?.find((g) => g.template_id === picked) ?? rows?.find((g) => g.is_active) ?? rows?.[0] ?? null;
  const img = (g: GiftOffer) => g.custom_image_url || g.default_image_url || offerArtPath(g.slug);
  // "Happy Valentine's Day!" reads right for dates and birthdays, not for "Welcome gift".
  const choicePhoto = (c: GiftChoice) => c.image_url || (c.discount_type === "reward" ? rewards.find((r) => r.id === c.gift_reward_id)?.image_url : treatments.find((t) => t.id === c.treatment_id)?.image_url) || null;
  // The photo they see is saved with the gift, so a later menu change doesn't alter it.
  const withPhoto = (c: GiftChoice): GiftChoice => ({ ...c, image_url: choicePhoto(c) });
  // Switching two gifts on: the first keeps what the offer gives today when it can, the rest starts from the menu.
  const startGifts = (g: GiftOffer): [GiftChoice, GiftChoice] => {
    const offer = (t?: MedspaTreatment): GiftChoice => ({ name: t?.name ?? "", treatment_id: t?.id ?? null, discount_type: "flat_cents", discount_value: 5000, gift_reward_id: null, image_url: null });
    const reward = g.discount_type === "reward" ? rewards.find((r) => r.id === g.gift_reward_id) : undefined;
    return reward ? [{ name: reward.name, treatment_id: null, discount_type: "reward", discount_value: null, gift_reward_id: reward.id, image_url: null }, offer(treatments[0])]
      : [offer(treatments[0]), offer(treatments[1] ?? treatments[0])];
  };
  const problem = edit?.gifts ? giftChoiceProblem(edit.gifts[0], 1) ?? giftChoiceProblem(edit.gifts[1], 2) : null;
  const festive = (g: GiftOffer) => g.trigger_type === "date" || g.trigger_type === "birthday";
  const who = SAMPLE_NAMES[beat % SAMPLE_NAMES.length];
  const claimBy = new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(300px,380px)_1fr]">
      {/* Preview: the patient's phone, with the push dropping in (CP-262, Dermis style) */}
      <section className={`overflow-hidden rounded-[16px] bg-white p-4 pb-0 ${shadow}`}>
        {current ? <>
          <p className="text-center text-[12px] text-faint">Preview</p>
          <div className="relative mx-auto mt-3 w-[262px]">
            {/* The push */}
            <div key={`${current.template_id}:${beat}`} className="offer-push absolute inset-x-[-14px] top-[-2px] z-10 flex items-start gap-2.5 rounded-[18px] bg-[#EDEEF0]/95 px-3 py-2.5 shadow-[0_12px_30px_-12px_rgba(20,24,36,.45)] ring-1 ring-black/5 backdrop-blur" aria-label="Push notification preview">
              {appIcon
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={appIcon} alt="" className="mt-0.5 h-8 w-8 shrink-0 rounded-[8px] object-cover ring-1 ring-black/5" />
                : <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-[13px] font-bold text-white" style={{ background: primary || "#1E2530" }}>{clinicName.slice(0, 1)}</span>}
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">{clinicName}</span><span className="shrink-0 text-[10.5px] text-faint">now</span></span>
                <span className="block truncate text-[13px] font-semibold leading-snug">{current.custom_title || (festive(current) ? `It's your ${current.name} gift!` : current.name)}</span>
                <span className="line-clamp-2 text-[12px] leading-snug text-sub">{current.custom_description || "We've made you a special gift... Tap to open!"}</span>
              </span>
            </div>
            {/* The phone */}
            <div className="overflow-hidden rounded-t-[36px] border-[8px] border-b-0 border-[#1E2530] bg-white">
              <div className="relative flex h-[30px] items-center justify-between px-5 text-[11px] font-semibold">
                <span>9:41</span>
                <span className="absolute left-1/2 top-0 h-[20px] w-[86px] -translate-x-1/2 rounded-b-[12px] bg-[#1E2530]" />
                <span className="flex items-center gap-1" aria-hidden>
                  <span className="flex items-end gap-[1.5px]">{[4, 6, 8, 10].map((h) => <span key={h} className="w-[2.5px] rounded-[1px] bg-ink" style={{ height: h }} />)}</span>
                  <span className="ml-1 h-[10px] w-[20px] rounded-[3px] border border-ink p-[1.5px]"><span className="block h-full w-[70%] rounded-[1px] bg-ink" /></span>
                </span>
              </div>
              <div className="px-3.5 pb-6 pt-4">
                <div className="flex items-baseline justify-between"><span className="text-[17px] font-semibold tracking-[-0.01em]">{current.gifts ? "Two gifts for you" : "A gift for you"}</span><span className="text-[11px] text-sub">{current.gifts ? "Expires in 7 days" : `Claim by ${claimBy}`}</span></div>
                <div className="relative mt-2.5 aspect-[5/3] overflow-hidden rounded-[14px] bg-page shadow-[0_12px_24px_-16px_rgba(23,28,45,.6)] ring-1 ring-black/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img key={img(current)} src={img(current)} alt="" className="offer-art-in h-full w-full object-cover" />
                  <span className="absolute bottom-[12%] left-[6%] -rotate-[9deg] rounded-[3px] bg-[#fdf1f3] px-2.5 py-1 text-[15px] leading-none text-[#3a2328] shadow-[0_3px_8px_rgba(70,40,15,.28)]" style={{ fontFamily: "'Caveat','Bradley Hand','Segoe Print',cursive", fontWeight: 600 }}>{who}</span>
                  <span className="absolute left-1/2 top-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#262b3d] px-2.5 py-1 text-[11px] font-medium text-white shadow-lg">Scratch to unwrap</span>
                </div>
                {current.gifts && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {current.gifts.map((c, i) => (
                      <div key={i} className="overflow-hidden rounded-[10px] bg-white ring-1 ring-line">
                        <div className="aspect-[5/4] bg-page">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {choicePhoto(c) && <img src={choicePhoto(c)!} alt="" className="h-full w-full object-cover" />}
                        </div>
                        <p className="line-clamp-2 px-1.5 py-1.5 text-center text-[10.5px] font-semibold leading-tight">{choiceLine(c, rewards)}</p>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-3 text-center text-[15px] font-semibold leading-tight tracking-[-0.01em]">{current.gifts ? occasionGreeting({ slug: current.slug, occasion: current.name, trigger: current.trigger_type }, who) : current.custom_title || (festive(current) ? `Happy ${current.name}!` : current.name)}</p>
                <p className="mt-1 text-center text-[12px] text-sub">{current.gifts ? "We picked two gifts for you" : current.custom_description || "We made you a special offer..."}</p>
                <p className="mt-2 text-center text-[12.5px] font-semibold" style={{ color: primary || undefined }}>{giftLine(current, rewards)}</p>
              </div>
            </div>
          </div>
        </> : <div className="mb-4 h-72 animate-pulse rounded-[12px] bg-page" />}
      </section>

      {/* Occasions */}
      <section className={`min-w-0 rounded-[16px] bg-white p-3 ${shadow}`}>
        <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_28px] gap-3 px-3 pb-1.5 pt-1 text-[11.5px] text-faint"><span>Occasion</span><span className="flex items-center justify-between gap-2"><span>Content</span>{current && <button type="button" onClick={() => setPerf(true)} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><IcChart className="h-3.5 w-3.5" strokeWidth={2.2} />Performance</button>}</span><span className="w-[74px]" /><span /></div>
        {!rows ? <div className="h-64 animate-pulse rounded-[12px] bg-page" /> : (
          <ul className="space-y-1">
            {rows.map((g) => {
              const on = current?.template_id === g.template_id;
              return (
                <li key={g.template_id} onClick={() => setPicked(g.template_id)} className={`grid cursor-pointer grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_28px] items-center gap-3 rounded-[10px] border px-3 py-2 transition ${on ? "border-brand/30 bg-brand/[.06]" : "border-transparent bg-[#F7F8F8] hover:bg-page"} ${locked ? "grayscale [&>span]:opacity-60" : ""}`}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="h-8 w-11 shrink-0 overflow-hidden rounded-[6px] bg-[#E4E6E8]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img(g)} alt="" className="h-full w-full object-cover object-[72%_50%]" loading="lazy" />
                    </span>
                    <span className={`truncate text-[13px] font-medium ${on ? "text-brand" : ""}`}>{g.custom_title || g.name}</span>
                  </span>
                  <span className={`truncate text-[13px] ${on ? "font-medium text-brand" : "text-sub"}`} title={`${WHEN[g.trigger_type] ?? g.trigger_type}`}>{giftLine(g, rewards)}</span>
                  {locked ? <LockPill className="w-[74px]" /> : <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); save({ ...g, is_active: !g.is_active }, g.is_active ? `${g.custom_title || g.name} is off` : `${g.custom_title || g.name} is on`); }}
                    className={`inline-flex h-6 w-[74px] items-center justify-center gap-1 rounded-full text-[11.5px] font-semibold ring-1 ${g.is_active ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-faint ring-line"}`}>
                    {g.is_active ? <><IcCheck className="h-3.5 w-3.5" />Active</> : "Off"}
                  </button>}
                  <button type="button" aria-label={`Edit ${g.name}`} onClick={(e) => { e.stopPropagation(); setEdit({ ...g }); }} className="grid h-7 w-7 place-items-center rounded-full text-sub hover:bg-white"><IcMore className="h-4 w-4" /></button>
                </li>
              );
            })}
            {rows.length === 0 && <li className="px-5 py-8 text-center text-[14px] text-sub">No gift templates available.</li>}
          </ul>
        )}
      </section>
      {perf && current && <OfferPerformance api={api} configId={current.config_id ?? null} title={current.custom_title || current.name} onClose={() => setPerf(false)} />}
      {edit && (
        <Modal wide title={edit.custom_title || edit.name} onClose={() => setEdit(null)}>
          <p className="mb-4 text-[14px] text-sub">{WHEN[edit.trigger_type]}. {edit.description}</p>
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <div className="space-y-4">
              <Field label="Title patients see"><Text value={edit.custom_title ?? ""} onChange={(v) => setEdit({ ...edit, custom_title: v || null })} placeholder={edit.name} /></Field>
              <Field label="Message"><Text area value={edit.custom_description ?? ""} onChange={(v) => setEdit({ ...edit, custom_description: v || null })} placeholder="Our thank-you for joining. Use it on any treatment." /></Field>
            </div>
            <Field label="Card" hint="Ready-made for this occasion. Upload your own to swap it."><Photo url={edit.custom_image_url && edit.custom_image_url !== offerArtUrl(edit.slug) ? edit.custom_image_url : null} fallback={edit.default_image_url || offerArtPath(edit.slug)} onChange={(u) => setEdit({ ...edit, custom_image_url: u })} upload={upload} folder="medspa/gifts" aspect="aspect-[5/3]" /></Field>
          </div>
          {uploadVoice && <VoiceField url={edit.voice_message_url} onChange={(u) => setEdit({ ...edit, voice_message_url: u })} upload={uploadVoice} say={say} />}
          <div className="mt-4 space-y-4">
            <Toggle on={!!edit.gifts} title="Let the patient choose between two gifts" sub="They scratch one card, see both, and keep one. The other closes."
              onChange={(v) => setEdit(v ? { ...edit, gifts: startGifts(edit) }
                : { ...edit, gifts: null, ...(["percent", "flat_cents"].includes(edit.discount_type) ? { discount_type: "none" as const, discount_value: null } : {}) })} />
            {edit.gifts && (
              <div className="grid gap-3 sm:grid-cols-2">
                {edit.gifts.map((c, i) => (
                  <GiftChoiceFields key={i} n={i + 1} c={c} photo={choicePhoto(c)} treatments={treatments} rewards={rewards} upload={upload}
                    onChange={(next) => setEdit({ ...edit, gifts: (i === 0 ? [next, edit.gifts![1]] : [edit.gifts![0], next]) })} />
                ))}
              </div>
            )}
            {!edit.gifts && <Field label="The gift">
              <Segmented value={edit.discount_type === "reward" || edit.discount_type === "points_bonus" ? edit.discount_type : "none"}
                options={[{ id: "reward", label: "A reward" }, { id: "points_bonus", label: "Bonus points" }, { id: "none", label: "Message only" }]}
                onChange={(v) => setEdit({ ...edit, discount_type: v, discount_value: v === "points_bonus" ? edit.discount_value ?? 100 : null, gift_reward_id: v === "reward" ? edit.gift_reward_id ?? rewards[0]?.id ?? null : null })} />
            </Field>}
            {!edit.gifts && edit.discount_type === "reward" && (
              <Field label="Which reward" hint="Patients scratch to reveal it, then show the code at the desk.">
                <select className="field" value={edit.gift_reward_id ?? ""} onChange={(e) => setEdit({ ...edit, gift_reward_id: e.target.value || null })}>
                  {rewards.map((r) => <option key={r.id ?? r.name} value={r.id ?? ""}>{r.name}</option>)}
                </select>
              </Field>
            )}
            {!edit.gifts && edit.discount_type === "points_bonus" && <Field label="Bonus points"><Text value={String(edit.discount_value ?? "")} onChange={(v) => setEdit({ ...edit, discount_value: parseInt(v.replace(/\D/g, "") || "0", 10) })} inputMode="numeric" /></Field>}
            <EngineGate badge="right"><Toggle on={edit.is_active} onChange={(v) => setEdit({ ...edit, is_active: v })} title="On" sub="Sends automatically when it's due" /></EngineGate>
          </div>
          {problem && <p className="mt-4 text-[13.5px] text-sub">{problem}</p>}
          <button type="button" className="btn-ink mt-6" disabled={busy || !!problem || (!edit.gifts && edit.discount_type === "reward" && !edit.gift_reward_id)} onClick={() => save(edit.gifts ? { ...edit, gifts: [withPhoto(edit.gifts[0]), withPhoto(edit.gifts[1])] } : edit, `${edit.custom_title || edit.name} saved`)}>{busy ? "Saving…" : "Save gift"}</button>
        </Modal>
      )}
    </div>
  );
}

/** CP-336: one of the two gifts: a treatment with money or a percentage off, or a reward, with its own photo. */
function GiftChoiceFields({ n, c, photo, treatments, rewards, upload, onChange }: {
  n: number; c: GiftChoice; photo: string | null; treatments: MedspaTreatment[]; rewards: RewardRow[]; upload: Upload; onChange: (c: GiftChoice) => void;
}) {
  const reward = c.discount_type === "reward";
  const [val, setVal] = useState(c.discount_value == null ? "" : String(c.discount_type === "percent" ? c.discount_value : c.discount_value / 100));
  const setValue = (v: string, type = c.discount_type) => {
    setVal(v);
    onChange({ ...c, discount_type: type, discount_value: type === "percent" ? parseInt(v.replace(/\D/g, "") || "0", 10) : toCents(v) });
  };
  return (
    <fieldset className="min-w-0 space-y-3 rounded-[16px] border border-line p-3.5">
      <legend className="px-1.5 text-[13.5px] font-semibold">Gift {n}</legend>
      <Segmented value={reward ? "reward" : "treatment"} options={[{ id: "treatment", label: "Treatment" }, { id: "reward", label: "A reward" }]}
        onChange={(v) => {
          const r = rewards[0], t = treatments[0];
          setVal("50");
          onChange(v === "reward"
            ? { name: r?.name ?? "", treatment_id: null, discount_type: "reward", discount_value: null, gift_reward_id: r?.id ?? null, image_url: null }
            : { name: t?.name ?? "", treatment_id: t?.id ?? null, discount_type: "flat_cents", discount_value: 5000, gift_reward_id: null, image_url: null });
        }} />
      {reward ? (
        <select className="field" aria-label={`Reward for gift ${n}`} value={c.gift_reward_id ?? ""}
          onChange={(e) => onChange({ ...c, gift_reward_id: e.target.value || null, name: rewards.find((r) => r.id === e.target.value)?.name ?? "", image_url: null })}>
          {rewards.map((r) => <option key={r.id ?? r.name} value={r.id ?? ""}>{r.name}</option>)}
        </select>
      ) : <>
        <select className="field" aria-label={`Treatment for gift ${n}`} value={c.treatment_id ?? ""}
          onChange={(e) => onChange({ ...c, treatment_id: e.target.value || null, name: treatments.find((t) => t.id === e.target.value)?.name ?? "", image_url: null })}>
          {!treatments.some((t) => t.id === c.treatment_id) && <option value={c.treatment_id ?? ""}>{c.name || "Pick a treatment"}</option>}
          {treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <input className="field" inputMode="decimal" aria-label={`Discount for gift ${n}`} value={val} onChange={(e) => setValue(e.target.value)} />
          <Segmented value={c.discount_type === "percent" ? "percent" : "flat_cents"} options={[{ id: "flat_cents", label: "$ off" }, { id: "percent", label: "% off" }]} onChange={(v) => setValue(val, v)} />
        </div>
      </>}
      <Photo url={c.image_url} fallback={photo ?? undefined} onChange={(u) => onChange({ ...c, image_url: u })} upload={upload} folder="medspa/gifts" aspect="aspect-[5/4]" />
    </fieldset>
  );
}
