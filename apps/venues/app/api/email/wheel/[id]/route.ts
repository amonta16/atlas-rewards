/**
 * CP-289 · GET /api/email/wheel/<business id>?v=<version> → PNG of the venue's prize wheel
 *
 * Shown in the Spin from home email (and its desk preview / test). Public on purpose: email
 * apps load images without a session, and the wheel is what members already see in the app
 * (labels and photos only; odds stay server-side). ?v= changes when the wheel changes, so
 * caches can keep each version for a day.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderWheelImage, type WheelImageSlice } from "@/lib/automations/wheel-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = (params.id ?? "").replace(/\.png$/i, "");
  if (!UUID.test(id)) return new NextResponse("not found", { status: 404 });
  const admin = createAdminClient();
  const [{ data: biz }, { data: seg }] = await Promise.all([
    admin.from("businesses").select("brand_colors, logo_url").eq("id", id).maybeSingle(),
    admin.rpc("mystery_wheel_segments", { p_business_id: id }),
  ]);
  if (!biz) return new NextResponse("not found", { status: 404 });
  const b = biz as { brand_colors: { primary?: string } | null; logo_url: string | null };
  return renderWheelImage({
    slices: (seg ?? []) as WheelImageSlice[],
    primary: b.brand_colors?.primary ?? null,
    logoUrl: b.logo_url,
  });
}
