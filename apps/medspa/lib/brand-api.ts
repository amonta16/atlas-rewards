"use client";
/** CP-330 · Reads and saves the brand kit (atlas_brand; RLS: staff read, managers write). The demo keeps it in this tab. */
import { createClient } from "@atlas/core/supabase/client";
import { cleanBrand, DEFAULT_BRAND, type Brand } from "./atlas-brand";

let demoKit: Brand = DEFAULT_BRAND;

export async function loadBrand(clinicId: string, local: boolean): Promise<Brand> {
  if (local) return demoKit;
  const { data } = await createClient().from("atlas_brand").select("kit").eq("business_id", clinicId).maybeSingle();
  return cleanBrand(data?.kit);
}
export async function saveBrand(clinicId: string, local: boolean, b: Brand): Promise<void> {
  const kit = cleanBrand(b);
  if (local) { demoKit = kit; return; }
  const { error } = await createClient().from("atlas_brand").upsert({ business_id: clinicId, kit }, { onConflict: "business_id" });
  if (error) throw new Error(/atlas_brand/.test(error.message) && /find|exist/.test(error.message) ? "Saving your brand isn't switched on yet." : "Couldn't save your brand. Try again.");
}
