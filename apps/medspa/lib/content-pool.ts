"use client";
/**
 * CP-293 · Creative engine, step 1: the shared content pool (UNDER CONSTRUCTION).
 *
 * Staff add photos and videos from their phones; they land in the PRIVATE
 * `content-pool` bucket (one folder per clinic) with a content_assets row.
 * Managers post shot requests ("3 vertical clips of the HydraFacial tip") that
 * staff fill. Later steps (AI analysis, idea cards, renders) read from here.
 *
 * Two implementations behind one interface, like lib/desk-api.ts:
 *   livePoolApi  · Supabase (RLS: staff of the clinic only; see cp293 SQL)
 *   demoPoolApi  · the example clinic: kept in this tab, nothing is uploaded
 */
import { createClient } from "@atlas/core/supabase/client";

export const POOL_BUCKET = "content-pool";
/** The project-wide Storage limit (50 MB while testing) caps the bucket's 500 MB. Raise both together. */
export const POOL_MAX_BYTES = 50 * 1024 * 1024;

export type PoolPeople = "nobody" | "staff" | "patient";
export type PoolStatus = "new" | "analysing" | "ready" | "held" | "failed";
export type PoolKind = "photo" | "video";

export type PoolAsset = {
  id: string;
  kind: PoolKind;
  /** Short-lived signed URL (or an object URL in the demo). */
  url: string | null;
  storage_path: string;
  mime: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration_s: number | null;
  people: PoolPeople;
  promo_ok: boolean;
  treatment_id: string | null;
  note: string | null;
  request_id: string | null;
  status: PoolStatus;
  mine: boolean;
  created_at: string;
};

export type ShotRequest = {
  id: string;
  title: string;
  detail: string | null;
  kind: "photo" | "video" | "any";
  wanted: number;
  filled: number;
  treatment_id: string | null;
  due_on: string | null;
  status: "open" | "closed";
  created_at: string;
};

export type MediaMeta = { width: number | null; height: number | null; duration_s: number | null };
export type NewUpload = {
  file: File;
  meta: MediaMeta;
  people: PoolPeople;
  promo_ok: boolean;
  treatment_id: string | null;
  note: string | null;
  request_id: string | null;
};
export type AssetPatch = Partial<Pick<PoolAsset, "people" | "promo_ok" | "treatment_id" | "note">>;
export type NewRequest = Pick<ShotRequest, "title" | "detail" | "kind" | "wanted" | "treatment_id" | "due_on">;

export interface PoolApi {
  list(): Promise<PoolAsset[]>;
  requests(): Promise<ShotRequest[]>;
  upload(u: NewUpload, onProgress?: (fraction: number) => void): Promise<PoolAsset>;
  update(id: string, patch: AssetPatch): Promise<void>;
  remove(a: PoolAsset): Promise<void>;
  addRequest(r: NewRequest): Promise<ShotRequest>;
  closeRequest(id: string): Promise<void>;
}

// ── Helpers ────────────────────────────────────────────────────────────────

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|3gp)$/i;
const PHOTO_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;

/** photo / video from the file's type, falling back to its name (iOS HEIC often has no type). */
export function kindOf(file: File): PoolKind | null {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("image/")) return "photo";
  if (VIDEO_EXT.test(file.name)) return "video";
  if (PHOTO_EXT.test(file.name)) return "photo";
  return null;
}

function mimeOf(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return ({ mov: "video/quicktime", mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", heic: "image/heic", heif: "image/heif", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as Record<string, string>)[ext] ?? "application/octet-stream";
}

function extOf(file: File, mime: string): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  return mime.split("/")[1]?.replace("quicktime", "mov").replace("jpeg", "jpg") ?? "bin";
}

/** Width, height and length, read in the browser before upload. Never throws. */
export function readMeta(file: File): Promise<MediaMeta> {
  const none: MediaMeta = { width: null, height: null, duration_s: null };
  const kind = kindOf(file);
  if (!kind || typeof window === "undefined") return Promise.resolve(none);
  const url = URL.createObjectURL(file);
  const done = (m: MediaMeta) => { URL.revokeObjectURL(url); return m; };
  return new Promise<MediaMeta>((resolve) => {
    const timer = setTimeout(() => resolve(done(none)), 8000);
    if (kind === "photo") {
      const img = new Image();
      img.onload = () => { clearTimeout(timer); resolve(done({ width: img.naturalWidth || null, height: img.naturalHeight || null, duration_s: null })); };
      img.onerror = () => { clearTimeout(timer); resolve(done(none)); }; // HEIC on desktop Chrome: fine, the worker reads it later
      img.src = url;
    } else {
      const v = document.createElement("video");
      v.preload = "metadata"; v.muted = true;
      v.onloadedmetadata = () => {
        clearTimeout(timer);
        const d = Number.isFinite(v.duration) ? Math.round(v.duration * 100) / 100 : null;
        resolve(done({ width: v.videoWidth || null, height: v.videoHeight || null, duration_s: d }));
      };
      v.onerror = () => { clearTimeout(timer); resolve(done(none)); };
      v.src = url;
    }
  });
}

const uuid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`);

// ── Live (Supabase) ──────────────────────────────────────────────────────────

type AssetRow = Omit<PoolAsset, "url" | "mine"> & { uploaded_by: string | null };
const ASSET_COLS = "id, kind, storage_path, mime, bytes, width, height, duration_s, people, promo_ok, treatment_id, note, request_id, status, uploaded_by, created_at";

/** Storage upload with progress (supabase-js has none): a plain XHR to the Storage REST API, as the signed-in user. */
function putObject(path: string, file: File, mime: string, token: string, onProgress?: (f: number) => void): Promise<void> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${base}/storage/v1/object/${POOL_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`);
    xhr.setRequestHeader("authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", key);
    xhr.setRequestHeader("content-type", mime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onProgress?.(1); resolve(); return; }
      let msg = `Upload failed (${xhr.status}).`;
      try { const j = JSON.parse(xhr.responseText) as { message?: string; error?: string }; msg = j.message || j.error || msg; } catch { /* keep */ }
      if (xhr.status === 413 || /maximum allowed size|too large/i.test(msg)) msg = "That file is too big to upload.";
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error("Upload stopped. Check the connection and try again."));
    xhr.send(file);
  });
}

export function livePoolApi(businessId: string): PoolApi {
  const supabase = createClient();
  let me: string | null = null;
  const userId = async () => {
    if (me) return me;
    const { data } = await supabase.auth.getUser();
    me = data.user?.id ?? null;
    return me;
  };
  const sign = async (rows: AssetRow[]): Promise<PoolAsset[]> => {
    const uid = await userId();
    const urls = new Map<string, string>();
    if (rows.length) {
      const { data } = await supabase.storage.from(POOL_BUCKET).createSignedUrls(rows.map((r) => r.storage_path), 60 * 60);
      for (const s of data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    return rows.map(({ uploaded_by, ...r }) => ({ ...r, duration_s: r.duration_s == null ? null : Number(r.duration_s), url: urls.get(r.storage_path) ?? null, mine: !!uid && uploaded_by === uid }));
  };

  return {
    async list() {
      const { data, error } = await supabase.from("content_assets").select(ASSET_COLS).eq("business_id", businessId).order("created_at", { ascending: false }).limit(300);
      if (error) throw new Error(error.message);
      return sign((data ?? []) as AssetRow[]);
    },
    async requests() {
      const [{ data, error }, { data: counts }] = await Promise.all([
        supabase.from("content_requests").select("id, title, detail, kind, wanted, treatment_id, due_on, status, created_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(50),
        supabase.from("content_assets").select("request_id").eq("business_id", businessId).not("request_id", "is", null),
      ]);
      if (error) throw new Error(error.message);
      const filled = new Map<string, number>();
      for (const c of (counts ?? []) as { request_id: string }[]) filled.set(c.request_id, (filled.get(c.request_id) ?? 0) + 1);
      return ((data ?? []) as Omit<ShotRequest, "filled">[]).map((r) => ({ ...r, filled: filled.get(r.id) ?? 0 }));
    },
    async upload(u, onProgress) {
      const kind = kindOf(u.file);
      if (!kind) throw new Error("Only photos and videos can go in the pool.");
      if (u.file.size > POOL_MAX_BYTES) throw new Error("That file is over 50 MB. Trim it on the phone first.");
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      if (!token) throw new Error("Signed out. Sign in again to upload.");
      const mime = mimeOf(u.file);
      const month = new Date().toISOString().slice(0, 7);
      const path = `${businessId}/${month}/${uuid()}.${extOf(u.file, mime)}`;
      await putObject(path, u.file, mime, token, onProgress);
      const { data, error } = await supabase.from("content_assets").insert({
        business_id: businessId, storage_path: path, kind, mime, bytes: u.file.size,
        width: u.meta.width, height: u.meta.height, duration_s: u.meta.duration_s,
        people: u.people, promo_ok: u.promo_ok, treatment_id: u.treatment_id, note: u.note, request_id: u.request_id,
      }).select(ASSET_COLS).single();
      if (error) {
        await supabase.storage.from(POOL_BUCKET).remove([path]).catch(() => {});
        throw new Error(error.message);
      }
      return (await sign([data as AssetRow]))[0];
    },
    async update(id, patch) {
      const { error } = await supabase.from("content_assets").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async remove(a) {
      const { error: e1 } = await supabase.storage.from(POOL_BUCKET).remove([a.storage_path]);
      if (e1) throw new Error(e1.message);
      const { error } = await supabase.from("content_assets").delete().eq("id", a.id);
      if (error) throw new Error(error.message);
    },
    async addRequest(r) {
      const { data, error } = await supabase.from("content_requests").insert({ business_id: businessId, ...r }).select("id, title, detail, kind, wanted, treatment_id, due_on, status, created_at").single();
      if (error) throw new Error(error.message);
      return { ...(data as Omit<ShotRequest, "filled">), filled: 0 };
    },
    async closeRequest(id) {
      const { error } = await supabase.from("content_requests").update({ status: "closed" }).eq("id", id);
      if (error) throw new Error(error.message);
    },
  };
}

// ── Demo (example clinic) ───────────────────────────────────────────────────

export function demoPoolApi(): PoolApi {
  const now = Date.now();
  const assets: PoolAsset[] = [];
  const reqs: ShotRequest[] = [
    { id: "r1", title: "HydraFacial tip in action", detail: "Close-up of the tip on skin, phone held upright, 5 seconds each. No faces needed.", kind: "video", wanted: 3, filled: 0, treatment_id: null, due_on: null, status: "open", created_at: new Date(now - 2 * 864e5).toISOString() },
    { id: "r2", title: "The treatment room, morning light", detail: "Wide shot of the room before the first client, lights on.", kind: "photo", wanted: 2, filled: 0, treatment_id: null, due_on: null, status: "open", created_at: new Date(now - 5 * 864e5).toISOString() },
  ];
  const fill = () => { for (const r of reqs) r.filled = assets.filter((a) => a.request_id === r.id).length; };
  return {
    async list() { return assets.map((a) => ({ ...a })); },
    async requests() { fill(); return reqs.map((r) => ({ ...r })); },
    async upload(u, onProgress) {
      const kind = kindOf(u.file);
      if (!kind) throw new Error("Only photos and videos can go in the pool.");
      for (const f of [0.25, 0.6, 1]) { await new Promise((r) => setTimeout(r, 180)); onProgress?.(f); }
      const a: PoolAsset = {
        id: uuid(), kind, url: URL.createObjectURL(u.file), storage_path: `demo/${u.file.name}`, mime: mimeOf(u.file), bytes: u.file.size,
        width: u.meta.width, height: u.meta.height, duration_s: u.meta.duration_s, people: u.people, promo_ok: u.promo_ok,
        treatment_id: u.treatment_id, note: u.note, request_id: u.request_id, status: u.people === "patient" ? "held" : "new", mine: true, created_at: new Date().toISOString(),
      };
      assets.unshift(a);
      return { ...a };
    },
    async update(id, patch) {
      const a = assets.find((x) => x.id === id);
      if (a) { Object.assign(a, patch); a.status = a.people === "patient" ? "held" : a.status === "held" ? "new" : a.status; }
    },
    async remove(a) { const i = assets.findIndex((x) => x.id === a.id); if (i >= 0) assets.splice(i, 1); },
    async addRequest(r) { const n: ShotRequest = { ...r, id: uuid(), filled: 0, status: "open", created_at: new Date().toISOString() }; reqs.unshift(n); return { ...n }; },
    async closeRequest(id) { const r = reqs.find((x) => x.id === id); if (r) r.status = "closed"; },
  };
}
