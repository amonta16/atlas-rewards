/**
 * lib/preview/store.ts — CP-232 · app_previews rows, slugs and URLs (server only).
 */
import { randomBytes, createHash, createHmac, timingSafeEqual } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PreviewColors } from "./colors";
import type { PreviewTreatment } from "./treatments";

let cachedDb: SupabaseClient | null = null;

/**
 * Service-role client for app_previews whose requests are never cached.
 * Next.js caches server fetch() GETs, and supabase-js reads with GET, so a plain
 * client could keep returning an old row ("building" forever). Server only.
 */
export function previewDb(): SupabaseClient {
  if (cachedDb) return cachedDb;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY (or NEXT_PUBLIC_SUPABASE_URL).");
  cachedDb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  return cachedDb;
}

export const PREVIEW_TTL_DAYS = 30; // CP-281: was 14. CP-313: the launch bonus is 72 hours now; the preview itself still lives 30 days
/** A build still "building" after this long is finished with fallbacks by the status poll (CP-233: deep builds take 1–2 min). */
export const STALE_BUILD_MS = 210_000;

export type PreviewRow = {
  id: string; slug: string; place_id: string | null; business_name: string; address: string | null;
  lat: number | null; lng: number | null; phone: string | null; website: string | null;
  logo_url: string | null; logo_is_monogram: boolean; colors: PreviewColors | Record<string, never>;
  treatments: PreviewTreatment[]; treatments_are_examples: boolean; source: "manual" | "auto";
  status: "building" | "ready" | "failed" | "claimed"; build_error: string | null; built_at: string | null;
  area_open: boolean | null; area_zip: string | null; expires_at: string; created_at: string; updated_at: string;
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null; utm_term: string | null;
  fbp: string | null; fbc: string | null;
  // CP-233
  contact_name: string | null; contact_phone: string | null; contact_email: string | null; contact_at: string | null;
  hero_url: string | null; font_family: string | null; about: string | null; team: PreviewTeamMember[];
  // CP-234
  booking_system: string | null; offered: string[]; challenges: string[]; priorities: string[];
  quiz_at: string | null; phone_verified_at: string | null; landing_lead_id: string | null;
  // CP-242 (audit step 4; undefined until that migration is applied)
  verified_at?: string | null; csv_imported_at?: string | null; csv_count?: number | null; app_installed_at?: string | null; desk_first_at?: string | null;
  // CP-245 (launch bonus)
  bonus_deadline_at?: string | null; bonus_claimed_at?: string | null;
};

export type PreviewTeamMember = { name: string; title: string; photo_url: string | null };

export const SLUG_RE = /^pv-[a-z0-9-]{3,64}$/;

/**
 * CP-323 · pitch apps: built by the team for a door visit (/agency/pitch-apps). Same table and build
 * as a preview, but the slug prefix keeps them out of the lead magnet: no sales page, no expiry, no
 * public edit/unlock/book routes (getPreviewBySlug skips them), and left out of the funnel's counts.
 */
export const TOUR_PREFIX = "pv-tour-";
export const TOUR_LIKE = `${TOUR_PREFIX}%`;
export const isTourSlug = (slug: string) => slug.startsWith(TOUR_PREFIX);
export const TOUR_EXPIRES = "2099-01-01T00:00:00.000Z";
export function newTourSlug(name: string): string {
  return newPreviewSlug(name.slice(0, 60)).replace(/^pv-(spa-)?/, TOUR_PREFIX);
}

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** "Glow Aesthetics" → "pv-glow-aesthetics-k3x9q2". The random tail makes slugs unguessable. */
export function newPreviewSlug(name: string): string {
  const s = slugify(name);
  const base = !s ? "spa" : s === "tour" || s.startsWith("tour-") ? `spa-${s}` : s; // "pv-tour-" is taken by pitch apps
  const tail = randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").padEnd(6, "x").slice(0, 6);
  return `pv-${base}-${tail}`;
}

export function medspaOrigin(): string {
  const host = (process.env.NEXT_PUBLIC_MEDSPA_HOST ?? "med.atlas-engine.app").replace(/^https?:\/\//, "").replace(/\/$/, "");
  return `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`;
}

/** The pitch app itself, and the link that opens it inside the installed MedSpa App. */
export const tourUrl = (slug: string) => `${medspaOrigin()}/${slug}`;
export const tourOpenUrl = (slug: string) => `${medspaOrigin()}/open/${slug}`;

export function previewUrl(slug: string): string {
  return `${medspaOrigin()}/p/${slug}`;
}

/**
 * CP-245.4 · the owner view: /p/<slug>?owner=<key> shows the full launch bonus on a 4-hour demo
 * clock (or its ended / booked states) and records nothing. Only Admin hands out the key, an HMAC
 * of the slug, so a prospect can't guess one; the med spa page checks it at /api/preview/owner-check.
 */
export function ownerViewKey(slug: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHmac("sha256", secret).update(`owner-view:${slug}`).digest("base64url").slice(0, 24) : "";
}
export function ownerViewUrl(slug: string): string | null {
  const k = ownerViewKey(slug);
  return k ? `${previewUrl(slug)}?owner=${k}` : null;
}
export function isOwnerViewKey(slug: string, key: string): boolean {
  const want = ownerViewKey(slug);
  if (!want || key.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(key), Buffer.from(want));
}

/** Audit step 4: the three things that unlock "Turn it on now" on the preview desk. */
export function progressOf(row: Pick<PreviewRow, "verified_at" | "csv_imported_at" | "app_installed_at">) {
  return { verified: !!row.verified_at, csv: !!row.csv_imported_at, installed: !!row.app_installed_at };
}

/** CP-237: the preview's front desk (opens in preview mode, no sign-in; nothing is saved). */
export function deskUrl(slug: string): string {
  return `${medspaOrigin()}/${slug}/desk`;
}

export function expiresAt(from = Date.now()): string {
  return new Date(from + PREVIEW_TTL_DAYS * 86_400_000).toISOString();
}

export function isExpired(row: Pick<PreviewRow, "expires_at">): boolean {
  return new Date(row.expires_at).getTime() <= Date.now();
}

/** Salted hash of the caller's IP (never stored raw). */
export function hashIpString(ip: string | null): string | null {
  if (!ip) return null;
  const salt = process.env.LANDING_LINK_SECRET || process.env.CRON_SECRET || "atlas";
  return createHash("sha256").update(`${salt}|${ip}`).digest("hex").slice(0, 32);
}

export async function getPreviewBySlug(slug: string): Promise<PreviewRow | null> {
  if (!SLUG_RE.test(slug) || isTourSlug(slug)) return null;
  const { data } = await previewDb().from("app_previews").select("*").eq("slug", slug).maybeSingle();
  return (data as PreviewRow | null) ?? null;
}

export async function getPreviewByPlace(placeId: string): Promise<PreviewRow | null> {
  const { data } = await previewDb().from("app_previews").select("*").eq("place_id", placeId).maybeSingle();
  return (data as PreviewRow | null) ?? null;
}

/** Uploads a normalized PNG logo to the public business-logos bucket. Returns its public URL. */
export async function uploadLogo(slug: string, png: Buffer): Promise<string | null> {
  const db = previewDb();
  const path = `previews/${slug}-${randomBytes(4).toString("hex")}.png`;
  const { error } = await db.storage.from("business-logos").upload(path, png, { contentType: "image/png", cacheControl: "31536000", upsert: false });
  if (error) {
    console.error("[preview] logo upload failed", error.message);
    return null;
  }
  return db.storage.from("business-logos").getPublicUrl(path).data.publicUrl ?? null;
}

/** CP-233: uploads one of the spa's re-encoded photos. Returns its public URL. */
export async function uploadPhoto(slug: string, jpeg: Buffer, kind: string): Promise<string | null> {
  const db = previewDb();
  const path = `previews/${slug}/${kind}-${randomBytes(5).toString("hex")}.jpg`;
  const { error } = await db.storage.from("business-logos").upload(path, jpeg, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) {
    console.error("[preview] photo upload failed", error.message);
    return null;
  }
  return db.storage.from("business-logos").getPublicUrl(path).data.publicUrl ?? null;
}
