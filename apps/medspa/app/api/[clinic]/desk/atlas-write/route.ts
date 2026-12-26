import { NextResponse, type NextRequest } from "next/server";
import { getClinic } from "@/lib/clinic";
import { getStaff } from "@/lib/staff";
import { claimIn } from "@/lib/atlas-claims";
import { avoided, cleanBrand } from "@/lib/atlas-brand";

/**
 * Desk → Atlas → "Another version" (CP-326). The model key lives in the venue app, so this hands the
 * caption over with the staff member's own session cookie (that route checks access again), then drops
 * any version that makes a health, safety or results claim.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: { clinic: string } }) {
  const clinic = await getClinic(params.clinic).catch(() => null);
  if (!clinic || clinic.id === "example") return NextResponse.json({ error: "Clinic not found." }, { status: 404 });
  if (typeof (await getStaff(clinic)) === "string") return NextResponse.json({ error: "Please sign in again." }, { status: 403 });
  const { subject, caption, tone, avoid } = (await req.json().catch(() => ({}))) as { subject?: unknown; caption?: unknown; tone?: unknown; avoid?: unknown };
  const brand = cleanBrand({ tone, avoid });
  const origin = process.env.VENUE_APP_ORIGIN || "https://www.atlas-engine.app";
  try {
    const res = await fetch(`${origin}/api/medspa/atlas-write`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: req.headers.get("cookie") ?? "" },
      body: JSON.stringify({ business_id: clinic.id, subject, caption, tone: brand.tone, avoid: brand.avoid }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { versions?: string[]; error?: string };
    if (!res.ok) return NextResponse.json({ error: body.error ?? "Atlas couldn't write that just now." }, { status: res.status });
    return NextResponse.json({ versions: (body.versions ?? []).filter((v) => !claimIn(v) && !avoided(v, brand.avoid)) });
  } catch {
    return NextResponse.json({ error: "Atlas couldn't write that just now. Your caption is unchanged." }, { status: 502 });
  }
}
