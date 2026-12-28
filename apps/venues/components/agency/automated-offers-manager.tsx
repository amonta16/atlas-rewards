"use client";
/**
 * AutomatedOffersManager (CP-29, redesigned in CP-333 to match the med spa desk).
 *
 *   • Left: the guest's phone, with the selected offer's real notification dropping in.
 *   • Right: every occasion with its card, its gift and an Active / Off button.
 *   • Performance: who was notified, opened it and redeemed it (offer-performance.tsx).
 *   • The dots open the editor (image, message, gift, voice note).
 *
 * Every occasion comes with a ready-made card (lib/offer-art.ts).
 */

import { useEffect, useMemo, useState } from "react";
import {
  Save, AlertCircle, MoreHorizontal, BarChart3, Check,
  ChevronLeft, Mic, Pencil,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AudioUploader } from "./audio-uploader";
import { ImageUploader } from "./image-uploader";
import { AutomatedOfferPopupPreview } from "./automated-offer-popup-preview";
import { OfferPhonePreview } from "./offer-phone-preview";
import { OfferPerformance } from "./offer-performance";
import { offerArtPath, offerArtUrl } from "@/lib/offer-art";
import { cn } from "@/lib/utils";
import type { Business } from "@/lib/types/database";

type Row = {
  template_id: string;
  slug: string;
  name: string;
  emoji: string | null;
  description: string | null;
  default_image_url: string | null;
  trigger_type: "date" | "birthday" | "anniversary" | "signup" | "inactivity";
  trigger_config: Record<string, any>;
  config_id: string | null;
  is_active: boolean;
  custom_title: string | null;
  custom_description: string | null;
  custom_image_url: string | null;
  // CP-42: 'reward' joins gift_reward_id; 'points_bonus' uses discount_value
  // as point count. 'percent' / 'flat_cents' are legacy — UI no longer
  // surfaces them but they still load correctly for businesses migrating.
  discount_type: "none" | "percent" | "flat_cents" | "points_bonus" | "reward";
  discount_value: number | null;
  voice_message_url: string | null;
  last_triggered_at: string | null;
  // CP-123: per-business yearly date ({month, day, window_days}) — set by
  // the manager for the Custom Occasion template; null = template default.
  custom_trigger_config?: { month?: number; day?: number; window_days?: number } | null;
  // CP-42: gift picker — either link to a Reward (QR redemption) or set
  // a points amount (no QR).
  gift_reward_id?: string | null;
  gift_reward_name?: string | null;
};

/** CP-42: single gift mode — either pick a Reward or award Points. */
type GiftMode = "reward" | "points";

type RewardOption = { id: string; name: string; point_cost: number };

/* ───────────────────────── helpers ───────────────────────── */

/** The offer's own photo, else the ready-made card for its occasion. */
function imageFor(row: Row): string {
  return row.custom_image_url || row.default_image_url || offerArtPath(row.slug);
}

/** Saving an offer without a photo stores its ready-made card, so the guest app shows it too. */
function imageToSave(row: Row): string | null {
  return row.custom_image_url || (row.default_image_url ? null : offerArtUrl(row.slug));
}

const WHEN: Record<Row["trigger_type"], string> = {
  signup: "When they join", birthday: "On their birthday", anniversary: "One year after they join",
  inactivity: "After time away", date: "Every year, to all members",
};

/** Human-readable content cell — CP-42: now mentions Reward gift OR points. */
function discountLabel(row: Row): string {
  if (row.discount_type === "reward") {
    return row.gift_reward_name ? row.gift_reward_name : "A reward";
  }
  if (row.discount_type === "points_bonus" && row.discount_value) {
    return `+${row.discount_value} points`;
  }
  // Legacy values still load — render them in case a business hasn't migrated yet.
  const v = row.discount_value ?? 0;
  switch (row.discount_type) {
    case "percent":      return `${v}% off`;
    case "flat_cents":   return `$${(v / 100).toFixed(0)} off`;
    default:             return "No gift";
  }
}

/** Friendly summary used in the panel subtitle. */
function triggerSubtitle(row: Row): string {
  const days = row.discount_type === "none" ? 7 : (row.discount_value ? 7 : 7);
  switch (row.trigger_type) {
    case "birthday":
      return `This offer will launch on every app user's birthday. Offer lasts ${days} days`;
    case "anniversary":
      return `This offer will launch on every app user's signup anniversary. Offer lasts ${days} days`;
    case "signup":
      return `This offer will launch the moment a new member signs up. Offer lasts ${days} days`;
    case "inactivity": {
      const d = (row.trigger_config as { days?: number })?.days ?? 14;
      return `This offer will launch when a member hasn't visited in ${d}+ days. Offer lasts ${days} days`;
    }
    case "date":
    default: {
      // CP-123: the business's own date wins over the template's.
      const cfg = (row.custom_trigger_config ?? row.trigger_config) as { month?: number; day?: number; window_days?: number; rule?: string };
      // CP-172: floating holidays (Memorial Day = last Monday of May, Labor Day = first Monday of September).
      if (cfg?.rule === "last_monday" || cfg?.rule === "first_monday") {
        const monthName = new Date(2000, (cfg.month ?? 1) - 1, 1).toLocaleString(undefined, { month: "long" });
        return `This offer will launch around the ${cfg.rule === "last_monday" ? "last" : "first"} Monday of ${monthName} — every year, date computed automatically. Offer lasts ${days} days`;
      }
      if (!cfg?.month || !cfg?.day) {
        return "Pick your date in the editor — it fires every year around the day you choose.";
      }
      const monthName = cfg.month
        ? new Date(2000, (cfg.month ?? 1) - 1, 1).toLocaleString(undefined, { month: "long" })
        : "the holiday";
      return `This offer will launch around ${monthName}${cfg.day ? ` ${cfg.day}` : ""}. Offer lasts ${days} days`;
    }
  }
}

/* ──────────────────────── component ──────────────────────── */

export function AutomatedOffersManager({ business }: { business: Business }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [editing, setEditing] = useState<Row | null>(null);
  /** The offer on the preview phone (template_id). */
  const [picked, setPicked] = useState<string | null>(null);
  const [perf, setPerf] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [savingErr, setSavingErr] = useState<string | null>(null);
  // CP-42: business's rewards — populates the Gift picker dropdown.
  const [rewards, setRewards] = useState<RewardOption[]>([]);

  async function load() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("list_automated_offers_for_business", {
      p_business_id: business.id,
    });
    setLoaded(true);
    if (error) {
      setSavingErr(error.message);
      return;
    }
    setRows((data ?? []) as Row[]);

    // CP-42: load active rewards for the gift picker. Silent if it fails.
    const { data: rRows } = await supabase
      .from("rewards")
      .select("id, name, point_cost")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("name");
    setRewards((rRows ?? []) as RewardOption[]);
  }
  useEffect(() => { load(); }, [business.id]);

  async function toggle(row: Row, next: boolean) {
    // A holiday offer notifies every member, possibly today if its date is close: ask first.
    if (next && row.trigger_type === "date" && !confirm(`Turn on ${row.custom_title || row.name}? Every member gets a notification around its date. If that's now, it goes out with the next daily run.`)) return;
    setSavingErr(null);
    setBusy(row.template_id);
    try { await saveToggle(row, next); } finally { setBusy(null); }
  }

  async function saveToggle(row: Row, next: boolean) {
    const supabase = createClient();
    const { error } = await supabase.rpc("upsert_business_automated_offer", {
      p_id: row.config_id ?? null,
      p_business_id: business.id,
      p_template_id: row.template_id,
      p_is_active: next,
      p_custom_title: row.custom_title,
      p_custom_description: row.custom_description,
      p_custom_image_url: imageToSave(row),
      p_discount_type: row.discount_type ?? "none",
      p_discount_value: row.discount_value,
      p_expires_after_days: 7,
      p_voice_message_url: row.voice_message_url,
      p_gift_reward_id: row.gift_reward_id ?? null,  // CP-42
      p_custom_trigger_config: row.custom_trigger_config ?? null,  // CP-123
    });
    if (error) { setSavingErr(error.message); return; }
    await load();
  }

  async function save() {
    if (!editing) return;
    setSavingErr(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("upsert_business_automated_offer", {
      p_id: editing.config_id ?? null,
      p_business_id: business.id,
      p_template_id: editing.template_id,
      p_is_active: editing.is_active,
      p_custom_title: editing.custom_title,
      p_custom_description: editing.custom_description,
      p_custom_image_url: imageToSave(editing),
      p_discount_type: editing.discount_type ?? "none",
      p_discount_value: editing.discount_value,
      p_expires_after_days: 7,
      p_voice_message_url: editing.voice_message_url,
      p_gift_reward_id: editing.gift_reward_id ?? null,  // CP-42
      p_custom_trigger_config: editing.custom_trigger_config ?? null,  // CP-123
    });
    if (error) { setSavingErr(error.message); return; }
    setEditing(null);
    await load();
  }

  /* ───────────────────────── render ───────────────────────── */

  const current = rows.find((r) => r.template_id === picked) ?? rows.find((r) => r.is_active) ?? rows[0] ?? null;
  const brand = business.brand_colors.primary;
  const card = "rounded-[16px] bg-white shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)] ring-1 ring-black/[.04]";

  return (
    <div className="flex flex-wrap items-start gap-4">
      {/* The guest's phone, with the notification dropping in */}
      <section className={cn("min-w-[300px] flex-[1_1_300px] overflow-hidden p-4 pb-0", card)} aria-label="Preview">
        {current ? <>
          <p className="text-center text-[13px] font-medium text-zinc-600">What guests get · {WHEN[current.trigger_type]}</p>
          <div className="mt-4">
            <OfferPhonePreview offer={current} image={imageFor(current)} gift={!current.discount_type || current.discount_type === "none" ? null : discountLabel(current)} business={business.name}
              icon={business.app_icon_url || business.logo_url || null} brand={brand} />
          </div>
        </> : <div className="mb-4 h-72 animate-pulse rounded-[12px] bg-zinc-100" />}
      </section>

      {/* Occasions */}
      <section className={cn("min-w-0 flex-[2.4_1_460px] p-3", card)} aria-label="Automated offers">
        <div className="flex items-center justify-between gap-3 px-3 pb-2 pt-1">
          <h3 className="text-[15px] font-semibold text-zinc-900">Automated offers</h3>
          {current && (
            <button type="button" onClick={() => setPerf(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold hover:bg-zinc-100" style={{ color: `color-mix(in srgb, ${brand} 80%, black)` }}>
              <BarChart3 className="h-4 w-4" strokeWidth={2.2} aria-hidden />Performance
            </button>
          )}
        </div>
        {!loaded ? <div className="h-64 animate-pulse rounded-[12px] bg-zinc-100" /> : (
          <ul className="space-y-1">
            {rows.map((r) => {
              const on = current?.template_id === r.template_id;
              const name = r.custom_title || r.name;
              return (
                <li key={r.template_id} style={on ? { background: `color-mix(in srgb, ${brand} 7%, white)`, borderColor: `color-mix(in srgb, ${brand} 35%, white)` } : undefined}
                  className={cn("flex items-center gap-2 rounded-[10px] border pr-2 transition-colors", on ? "" : "border-transparent bg-zinc-50 hover:bg-zinc-100")}>
                  <button type="button" aria-pressed={on} onClick={() => setPicked(r.template_id)} className="grid min-w-0 flex-1 grid-cols-1 items-center gap-x-3 px-3 py-2 text-left sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="h-9 w-[50px] shrink-0 overflow-hidden rounded-[7px] bg-zinc-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imageFor(r)} alt="" loading="lazy" className="h-full w-full object-cover object-[72%_50%]" />
                      </span>
                      <span className="line-clamp-2 text-[14px] font-medium leading-snug text-zinc-900 sm:line-clamp-1">{name}</span>
                    </span>
                    <span className="truncate pl-[60px] text-[13px] text-zinc-600 sm:pl-0">{discountLabel(r)}</span>
                  </button>
                  <button type="button" disabled={busy === r.template_id} aria-pressed={r.is_active} aria-label={`${name}: ${r.is_active ? "active, turn off" : "off, turn on"}`} onClick={() => toggle(r, !r.is_active)}
                    className={cn("inline-flex h-7 w-[78px] shrink-0 items-center justify-center gap-1 rounded-full text-[12px] font-semibold ring-1 disabled:opacity-50", r.is_active ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-zinc-600 ring-zinc-200 hover:ring-zinc-400")}>
                    {r.is_active ? <><Check className="h-3.5 w-3.5" aria-hidden />Active</> : "Off"}
                  </button>
                  <button type="button" aria-label={`Edit ${name}`} onClick={() => { setPicked(r.template_id); setEditing(r); }} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-zinc-600 hover:bg-white">
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
            {rows.length === 0 && !savingErr && <li className="px-5 py-8 text-center text-[14px] text-zinc-600">No occasions to show yet.</li>}
          </ul>
        )}
        {savingErr && !editing && (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-[13px] text-rose-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{savingErr}</p>
        )}
      </section>

      {perf && current && (
        <OfferPerformance businessId={business.id} brand={brand} configId={current.config_id} title={current.custom_title || current.name}
          broadcast={current.trigger_type === "date"} lastSentAt={current.last_triggered_at} onClose={() => setPerf(false)} />
      )}

      {editing && (
        <EditPanel
          row={editing}
          business={business}
          rewards={rewards}
          error={savingErr}
          onClose={() => { setSavingErr(null); setEditing(null); }}
          onChange={(patch) => setEditing({ ...editing, ...patch })}
          onSave={save}
        />
      )}
    </div>
  );
}

/* ───────────────────────── edit panel ───────────────────────── */

function EditPanel({
  row, business, rewards, error, onClose, onChange, onSave,
}: {
  row: Row;
  business: Business;
  rewards: RewardOption[];
  error: string | null;
  onClose: () => void;
  onChange: (patch: Partial<Row>) => void;
  onSave: () => void;
}) {
  const businessId = business.id;
  // CP-42: gift mode replaces the old discount tab. Default to whatever
  // was saved (reward, points_bonus, or fallback to reward if unset).
  const initialMode: GiftMode = useMemo(() => {
    if (row.discount_type === "points_bonus") return "points";
    return "reward";
  }, [row.discount_type]);
  const [giftMode, setGiftMode] = useState<GiftMode>(initialMode);

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* scrim */}
      <div className="flex-1 bg-black/40" onClick={onClose} />

      {/* slide-in sheet */}
      <div className="w-full sm:w-[480px] bg-white h-full overflow-y-auto shadow-2xl">
        {/* header */}
        <div className="px-5 pt-5 pb-3 flex items-center gap-3">
          <button onClick={onClose} className="h-9 w-9 rounded-full hover:bg-zinc-100 flex items-center justify-center" aria-label="Close">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold flex-1">Edit automated offer</h2>
        </div>

        <div className="px-5 pb-32 space-y-5">
          {/* CP-29.1: live popup preview at the top — reflects every edit so
              the agency can see exactly what their customer will see when
              this offer fires. Auto-loops the wrap → reveal → dismiss cycle. */}
          <div className="rounded-2xl bg-zinc-50 py-4">
            <AutomatedOfferPopupPreview
              business={business}
              draft={{
                template_id: row.template_id,
                name: row.name,
                emoji: row.emoji,
                custom_title: row.custom_title,
                custom_description: row.custom_description,
                custom_image_url: row.custom_image_url,
                default_image_url: row.default_image_url,
                slug: row.slug,
                discount_type: row.discount_type,
                discount_value: row.discount_value,
                voice_message_url: row.voice_message_url,
              }}
            />
          </div>

          {/* Title + subtitle */}
          <div>
            <h3 className="text-lg font-extrabold">{row.name}</h3>
            <p className="text-sm text-zinc-500 mt-1 leading-snug">
              {triggerSubtitle(row)}
            </p>
          </div>

          {/* CP-123: Custom Occasion — the manager picks the yearly date. */}
          {row.slug === "custom_occasion" && (
            <div className="rounded-2xl border bg-white p-3">
              <Label className="text-xs text-muted-foreground uppercase tracking-widest font-bold">
                When does it fire?
              </Label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <select
                  value={row.custom_trigger_config?.month ?? ""}
                  onChange={(e) => onChange({
                    custom_trigger_config: {
                      window_days: 3,
                      ...(row.custom_trigger_config ?? {}),
                      month: e.target.value ? Number(e.target.value) : undefined,
                    },
                  })}
                  className="h-10 rounded-lg border bg-white px-2 text-sm font-semibold"
                  aria-label="Month"
                >
                  <option value="">Month…</option>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {new Date(2000, i, 1).toLocaleString(undefined, { month: "long" })}
                    </option>
                  ))}
                </select>
                <select
                  value={row.custom_trigger_config?.day ?? ""}
                  onChange={(e) => onChange({
                    custom_trigger_config: {
                      window_days: 3,
                      ...(row.custom_trigger_config ?? {}),
                      day: e.target.value ? Number(e.target.value) : undefined,
                    },
                  })}
                  className="h-10 rounded-lg border bg-white px-2 text-sm font-semibold"
                  aria-label="Day"
                >
                  <option value="">Day…</option>
                  {Array.from({ length: 31 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
                <select
                  value={row.custom_trigger_config?.window_days ?? 3}
                  onChange={(e) => onChange({
                    custom_trigger_config: {
                      ...(row.custom_trigger_config ?? {}),
                      window_days: Number(e.target.value),
                    },
                  })}
                  className="h-10 rounded-lg border bg-white px-2 text-sm font-semibold"
                  aria-label="Days around the date"
                >
                  {[1, 3, 5, 7, 14].map(w => (
                    <option key={w} value={w}>±{w} day{w === 1 ? "" : "s"}</option>
                  ))}
                </select>
              </div>
              <p className="text-[10px] text-zinc-500 mt-1.5">
                Fires every year around this date — name it with the title field
                below (e.g. &ldquo;Shop Anniversary&rdquo;).
              </p>
              {(!row.custom_trigger_config?.month || !row.custom_trigger_config?.day) && (
                <p className="text-[11px] font-semibold text-amber-600 mt-1">
                  ⚠ No date picked yet — this occasion won&rsquo;t fire until you choose one.
                </p>
              )}
            </div>
          )}

          {/* Image — CP-42: real upload. ImageUploader uploads to the
              reward-images bucket; the URL is saved to custom_image_url
              so the Home banner + popup preview render it. */}
          <div>
            <Label className="text-xs text-muted-foreground uppercase tracking-widest font-bold">
              Card image
            </Label>
            <div className="mt-1.5">
              <ImageUploader
                bucket="reward-images"
                pathPrefix={`automated-offers/${businessId}`}
                value={row.custom_image_url || imageFor(row)}
                onChange={(url) => onChange({ custom_image_url: url })}
                aspectClass="aspect-[4/3]"
                library={{ category: "offer", industry: business.industry }}
              />
            </div>
            <p className="text-[10px] text-zinc-500 mt-1">
              Ready-made for this occasion. Upload your own to swap it.
            </p>
          </div>

          {/* Active toggle — its own row now that image got its own block */}
          <div className="rounded-2xl border bg-white p-3 flex items-center justify-between">
            <Label className="cursor-pointer text-sm font-semibold">Active</Label>
            <Switch
              checked={row.is_active}
              onCheckedChange={(v) => onChange({ is_active: v })}
            />
          </div>

          {/* Personalize headline/description — optional, collapsed by default
              so the panel stays clean. The popup preview above updates live
              as the agency types so this feels concrete, not abstract. */}
          <details className="rounded-2xl border bg-white p-3 group">
            <summary className="cursor-pointer text-sm font-bold flex items-center gap-2">
              <Pencil className="h-3.5 w-3.5 text-zinc-500" /> Personalize message
              <span className="ml-auto text-[10px] font-normal text-zinc-400">optional</span>
            </summary>
            <div className="mt-3 space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground">Headline</Label>
                <Input
                  value={row.custom_title ?? ""}
                  onChange={(e) => onChange({ custom_title: e.target.value })}
                  placeholder="NAME, happy birthday!"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Use <code>NAME</code> as a placeholder for the customer's first name.
                </p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Description</Label>
                <Input
                  value={row.custom_description ?? ""}
                  onChange={(e) => onChange({ custom_description: e.target.value })}
                  placeholder="We got you a little gift!"
                />
              </div>
            </div>
          </details>

          {/* CP-42: GIFT picker — replaces the old Discount section. The
              admin picks ONE of two modes:
                • Pick a Reward → customer gets a QR redemption when the
                                  offer fires
                • Award Points  → customer gets a points credit (no QR) */}
          <section>
            <h3 className="text-base font-extrabold mb-2">Gift</h3>

            <div className="rounded-full bg-zinc-100 p-1 grid grid-cols-2 mb-3">
              <button
                type="button"
                onClick={() => {
                  setGiftMode("reward");
                  onChange({ discount_type: "reward", discount_value: null });
                }}
                className={`text-sm font-bold py-2 rounded-full transition ${
                  giftMode === "reward" ? "bg-white shadow text-zinc-900" : "text-zinc-500"
                }`}
              >
                🎁 Pick a Reward
              </button>
              <button
                type="button"
                onClick={() => {
                  setGiftMode("points");
                  onChange({ discount_type: "points_bonus", gift_reward_id: null });
                }}
                className={`text-sm font-bold py-2 rounded-full transition ${
                  giftMode === "points" ? "bg-white shadow text-zinc-900" : "text-zinc-500"
                }`}
              >
                ✨ Award Points
              </button>
            </div>

            {giftMode === "reward" && (
              <>
                <Label className="text-xs text-muted-foreground">Which reward?</Label>
                <select
                  value={row.gift_reward_id ?? ""}
                  onChange={(e) => onChange({
                    gift_reward_id: e.target.value || null,
                    discount_type: "reward",
                  })}
                  className="mt-1 w-full h-11 rounded-md border bg-white px-3 text-sm"
                >
                  <option value="">— Select a reward —</option>
                  {rewards.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.point_cost.toLocaleString()} pt value)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Customer gets a QR they can show at the front desk to redeem.
                  {rewards.length === 0 && (
                    <> Add rewards in the <b>Rewards</b> tab first.</>
                  )}
                </p>
              </>
            )}

            {giftMode === "points" && (
              <>
                <Label className="text-xs text-muted-foreground">Points to award</Label>
                <div className="relative mt-1">
                  <Input
                    type="number"
                    min={1}
                    step={10}
                    value={row.discount_value ?? ""}
                    onChange={(e) => {
                      const n = e.target.value === "" ? null : parseInt(e.target.value, 10);
                      onChange({
                        discount_type: "points_bonus",
                        discount_value: Number.isFinite(n as number) ? (n as number) : null,
                      });
                    }}
                    placeholder="200"
                    className="pr-20"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">
                    points
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Credited the moment the offer fires. No QR needed — the customer just sees their balance go up.
                </p>
              </>
            )}
          </section>

          {/* Voice message section */}
          <section>
            <h3 className="text-base font-extrabold mb-2">Voice message (optional)</h3>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-100 px-3 py-2.5 mb-3 flex items-center gap-2 text-[12px] font-semibold text-emerald-800">
              <Mic className="h-3.5 w-3.5 text-emerald-600" />
              See a +158% boost in conversions using voice notes!
            </div>
            <AudioUploader
              pathPrefix={businessId}
              value={row.voice_message_url}
              onChange={(url) => onChange({ voice_message_url: url })}
            />
          </section>

          {/* CP-29: product include/exclude block intentionally removed. */}
        </div>

        {/* sticky footer */}
        <div className="fixed bottom-0 right-0 w-full sm:w-[480px] border-t bg-white px-5 py-4">
          {error && <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</p>}
          <div className="flex items-center justify-between gap-3">
          <button onClick={onClose} className="text-sm font-semibold text-zinc-600 hover:text-zinc-900 px-3 py-2">
            Cancel
          </button>
          <Button onClick={onSave} className="rounded-full px-6 bg-zinc-900 hover:bg-zinc-800 text-white">
            <Save className="h-4 w-4 mr-1.5" /> Update offer
          </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
