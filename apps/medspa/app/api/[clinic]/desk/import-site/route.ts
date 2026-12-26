import { NextResponse, type NextRequest } from "next/server";
import { getClinic } from "@/lib/clinic";
import { getStaff } from "@/lib/staff";

/**
 * Desk → App builder → Import from website (CP-325). The reader lives in the venue
 * app (it has the site crawler and the model key), so this hands the request over
 * with the admin's own session cookie; that route checks the admin role again.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest, { params }: { params: { clinic: string } }) {
  const clinic = await getClinic(params.clinic).catch(() => null);
  if (!clinic || clinic.id === "example") return NextResponse.json({ error: "Clinic not found." }, { status: 404 });
  const staff = await getStaff(clinic);
  if (typeof staff === "string" || staff.role !== "agency_admin") return NextResponse.json({ error: "Only the Atlas team can import a website." }, { status: 403 });
  const { url } = (await req.json().catch(() => ({}))) as { url?: unknown };
  const origin = process.env.VENUE_APP_ORIGIN || "https://www.atlas-engine.app";
  try {
    const res = await fetch(`${origin}/api/agency/medspa-import`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: req.headers.get("cookie") ?? "" },
      body: JSON.stringify({ business_id: clinic.id, url }),
      cache: "no-store",
    });
    const body = await res.json().catch(() => ({ error: "The import took too long. Please try again." }));
    return NextResponse.json(body, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Couldn't reach the importer. Please try again." }, { status: 502 });
  }
}
