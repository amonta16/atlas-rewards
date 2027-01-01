/**
 * CP-342 · Saved treatments and shop items ("Save" → the Saved row on Profile).
 * Patients read only their own rows (RLS); saving goes through medspa_set_saved.
 * The example clinics keep saves in a cookie and never touch the database.
 */
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient, getCachedUser } from "@atlas/core/supabase/server";
import { activeTreatments, type Clinic } from "./clinic";
import { fromPrice, priceLabel } from "./plans";
import { DEMO_SAVES_COOKIE, readDemoSaves } from "./save-keys";

/** Saved keys, newest first. null: saving isn't available (the database is older than CP-342), so no Save buttons. */
export const getSaved = cache(async (clinic: Clinic): Promise<string[] | null> => {
  if (clinic.id === "example") return readDemoSaves(cookies().get(DEMO_SAVES_COOKIE)?.value)[clinic.slug] ?? [];
  const user = await getCachedUser().catch(() => null);
  if (!user) return []; // guests see Save; tapping it asks them to sign in
  const { data, error } = await createClient().from("medspa_saves").select("item_key").eq("business_id", clinic.id).order("created_at", { ascending: false }).limit(100);
  return error ? null : (data as { item_key: string }[]).map((r) => r.item_key);
});

export type SavedItem = { key: string; name: string; price: string; image: string | null; href: string };

/** Saved things still on the menu. What the clinic took down simply drops off. */
export function savedItems(clinic: Clinic, keys: string[]): SavedItem[] {
  const base = `/${clinic.slug}/shop`;
  const all = new Map<string, SavedItem>([
    ...activeTreatments(clinic).map((t): [string, SavedItem] => [`t:${t.id}`, { key: `t:${t.id}`, name: t.name, price: fromPrice(t), image: t.image_url, href: `${base}/treatment/${t.id}` }]),
    ...(clinic.cfg.shop.enabled ? clinic.cfg.shop.items.filter((i) => i.is_active) : []).map((i): [string, SavedItem] =>
      [`i:${i.id}`, { key: `i:${i.id}`, name: i.name, price: i.kind === "gift_card" ? "Gift card" : priceLabel(i.price_cents), image: i.image_url, href: `${base}/item/${i.id}` }]),
  ]);
  return keys.map((k) => all.get(k)).filter((x): x is SavedItem => !!x);
}
