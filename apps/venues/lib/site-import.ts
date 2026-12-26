/**
 * lib/site-import.ts — CP-325 · adding a website import to the app config.
 * The same file is in apps/medspa/lib and apps/venues/lib (each app has its own builder); keep them equal.
 */
import { newId, type MedspaConfig, type MedspaShopItem, type MedspaTreatment } from "./medspa";

export type ImportedTreatment = { name: string; category: string; price_cents: number | null; duration_minutes: number | null; description: string; image_url: string | null };
export type ImportedProduct = { name: string; price_cents: number | null; description: string; image_url: string | null };
export type SiteImport = { treatments: ImportedTreatment[]; products: ImportedProduct[]; pagesRead: number; partial: boolean };

const key = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, "");
export const onMenu = (cfg: MedspaConfig, name: string) => cfg.treatments.some((t) => key(t.name) === key(name));
export const inShop = (cfg: MedspaConfig, name: string) => cfg.shop.items.some((i) => key(i.name) === key(name));

/**
 * Adds the picked items and never touches what's already there. An unknown length is 0 (the app leaves
 * it out) and there's no recall window: when a patient is due again is the clinic's call, not the website's.
 */
export function addImported<C extends MedspaConfig>(cfg: C, picked: { treatments: ImportedTreatment[]; products: ImportedProduct[] }): C {
  const treatments: MedspaTreatment[] = picked.treatments.filter((t) => !onMenu(cfg, t.name)).map((t) => ({
    id: newId("tr"), name: t.name, category: t.category, recall_weeks: null, duration_minutes: t.duration_minutes ?? 0,
    price_cents: t.price_cents, member_price_cents: null, description: t.description, aftercare: [], image_url: t.image_url, is_active: true, booking_url: null,
  }));
  const products: MedspaShopItem[] = picked.products.filter((p) => !inShop(cfg, p.name)).map((p) => ({
    id: newId("sh"), kind: "product", name: p.name, description: p.description, price_cents: p.price_cents, member_price_cents: null, image_url: p.image_url,
    treatment_id: null, sessions: null, amounts: [], pickup_note: "Ready at the front desk on your next visit.", featured: false, is_active: true,
  }));
  return {
    ...cfg,
    treatments: [...cfg.treatments, ...treatments],
    // Products only show when the Shop is on.
    shop: { ...cfg.shop, enabled: cfg.shop.enabled || products.length > 0, items: [...cfg.shop.items, ...products] },
  };
}
