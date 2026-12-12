import { NextResponse } from "next/server";
import { calendarConfigured, getBusy } from "@/lib/google-calendar";
import { HOST_TZ } from "@/lib/landing/availability";
import { ONBOARD_CALL_MINUTES } from "@/lib/onboarding";
import { clinicContact, onboardingStaff, openOnboardingSlots } from "@/lib/onboarding-server";

/**
 * GET /api/agency/onboarding/slots?business_id=… — CP-295
 * Open 45-minute onboarding-call times for the next two weeks (demo-call hours minus the
 * Google Calendar's busy times) and the clinic's contact to pre-fill the invite.
 * Atlas admins and VAs only. `live: false` = the calendar isn't connected (nothing subtracted).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await onboardingStaff())) return NextResponse.json({ error: "Atlas team only." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("business_id") ?? "";
  const now = new Date();
  let live = false;
  let busy: { start: number; end: number }[] = [];
  if (calendarConfigured()) {
    try { busy = await getBusy(now, new Date(now.getTime() + 15 * 86_400_000)); live = true; }
    catch (e) { console.error("[onboarding] freeBusy failed", e); }
  }
  const contact = /^[0-9a-f-]{36}$/i.test(id) ? await clinicContact(id).catch(() => null) : null;
  return NextResponse.json(
    { live, tz: HOST_TZ, minutes: ONBOARD_CALL_MINUTES, slots: openOnboardingSlots(busy, now).map((d) => d.toISOString()), contact },
    { headers: { "Cache-Control": "no-store" } },
  );
}
