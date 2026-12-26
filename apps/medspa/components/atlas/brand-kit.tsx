"use client";
/** CP-330 · The clinic's brand kit: stage, tone, look, color and words to avoid. Managers only; it changes Atlas's posts, not the app. */
import { useState } from "react";
import { LOOKS, STAGES, TONES, cleanBrand, type Brand, type Look, type Stage, type Tone } from "@/lib/atlas-brand";
import { saveBrand } from "@/lib/brand-api";
import { brandTone } from "@/lib/brand-tone";
import { Modal } from "../desk/ui";

export function BrandKit({ clinic, local, brand, guess, onClose, onSaved }: { clinic: { id: string; primary: string }; local: boolean; brand: Brand; guess: Stage; onClose: () => void; onSaved: (b: Brand) => void }) {
  const [b, setB] = useState(brand);
  const [avoid, setAvoid] = useState(brand.avoid.join(", "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const color = b.color ?? clinic.primary, tone = brandTone(color);
  async function save() {
    const next = cleanBrand({ ...b, avoid: avoid.split(/[,\n]/) });
    setBusy(true); setError("");
    try { await saveBrand(clinic.id, local, next); onSaved(next); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  const field = "mb-2 text-[13.5px] font-semibold";
  const option = (on: boolean) => `rounded-[14px] px-3 py-2.5 text-left ring-2 ${on ? "bg-white ring-ink" : "bg-page ring-transparent"}`;
  return (
    <Modal title="Your brand" onClose={onClose} wide>
      <p className="-mt-2 mb-5 text-[13.5px] text-sub">Atlas uses this for the posts he suggests. It doesn&apos;t change your app.</p>
      <div className="space-y-5">
        <fieldset>
          <legend className={field}>Where is your clinic now?</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(STAGES) as Stage[]).map((id) => (
              <button key={id} type="button" aria-pressed={(b.stage ?? guess) === id} onClick={() => setB((x) => ({ ...x, stage: id }))} className={option((b.stage ?? guess) === id)}>
                <span className="block text-[14px] font-semibold">{STAGES[id]}</span>
                <span className="block text-[12.5px] leading-snug text-sub">{id === "new" ? "Mostly trust and education" : id === "growing" ? "A balanced mix" : "More offers and kind words"}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className={field}>How do you talk?</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(TONES) as Tone[]).map((id) => (
              <button key={id} type="button" aria-pressed={b.tone === id} onClick={() => setB((x) => ({ ...x, tone: id }))} className={option(b.tone === id)}>
                <span className="block text-[14px] font-semibold">{TONES[id].label}</span>
                <span className="block text-[12.5px] leading-snug text-sub">{TONES[id].note}</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px] text-sub">Used when you tap &quot;Another version&quot;.</p>
        </fieldset>
        <fieldset>
          <legend className={field}>How should posts look?</legend>
          <div className="flex flex-wrap items-end gap-3">
            {(Object.keys(LOOKS) as Look[]).map((id) => (
              <button key={id} type="button" aria-pressed={b.look === id} onClick={() => setB((x) => ({ ...x, look: id }))} className="text-center">
                <span className={`block h-[92px] w-[74px] overflow-hidden rounded-[12px] ring-2 ${b.look === id ? "ring-ink" : "ring-line"}`} style={{ background: id === "bold" ? `linear-gradient(150deg, ${tone["--p-deep"]}, ${tone["--p-deeper"]})` : id === "soft" ? tone["--p-tint"] : "#fff" }}>
                  <span className="relative block h-full">
                    {id === "soft" && <><span className="absolute right-2.5 top-3 h-9 w-7 rounded-t-full bg-white" /><span className="absolute right-[30px] top-6 h-6 w-5 rounded-t-full" style={{ background: tone["--p-card"] }} /></>}
                    {id === "clean" && <span className="absolute left-2.5 top-3 h-1 w-4" style={{ background: tone["--p-card"] }} />}
                    {[22, 14].map((y, i) => <span key={y} className="absolute left-2.5 h-[5px] rounded-full" style={{ bottom: y, width: i ? 30 : 46, background: id === "bold" ? "#fff" : "#171B26" }} />)}
                  </span>
                </span>
                <span className="mt-1.5 block text-[13px] font-medium">{LOOKS[id]}</span>
              </button>
            ))}
            <span className="ml-auto flex items-center gap-2.5">
              <label className="flex items-center gap-2 text-[13px] font-medium"><input type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#1e5bd8"} onChange={(e) => setB((x) => ({ ...x, color: e.target.value }))} className="h-10 w-12 cursor-pointer rounded-[10px] bg-page p-1" />Color</label>
              {b.color && <button type="button" onClick={() => setB((x) => ({ ...x, color: null }))} className="h-10 text-[13px] text-sub underline">Use app color</button>}
            </span>
          </div>
        </fieldset>
        <label className="block">
          <span className={`block ${field}`}>Words you never use</span>
          <input value={avoid} onChange={(e) => setAvoid(e.target.value.slice(0, 600))} placeholder="cheap, deal, clients" className="h-11 w-full rounded-[14px] bg-page px-3.5 text-[14.5px] outline-none focus:ring-2 focus:ring-ink/80" />
          <span className="mt-1.5 block text-[12.5px] text-sub">Separate them with commas.</span>
        </label>
      </div>
      {error && <p role="alert" className="mt-4 rounded-[12px] bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{error}</p>}
      <button type="button" onClick={save} disabled={busy} className="btn-ink mt-6">{busy ? "Saving…" : "Save"}</button>
    </Modal>
  );
}
