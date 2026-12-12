import { NextResponse } from "next/server";
import { calendarConfigured, createDemoEvent, getBusy } from "@/lib/google-calendar";
import { EMAIL_RE, clean } from "@/lib/landing/notify";
import { ONBOARD_CALL_MINUTES } from "@/lib/onboarding";
import { isOfferedStart, onboardingStaff } from "@/lib/onboarding-server";

/**
 * POST /api/agency/onboarding/book — CP-295
 * Someone at Atlas books the onboarding call FOR the clinic (on the sales call, no booking
 * link): the time is saved as the clinic's kickoff (hub_set_kickoff, as the signed-in staff
 * member) and, when Google Calendar is connected, an event with a Meet link is created and
 * Google emails the owner the invite. Not connected → the time is still saved and we say so.
 * Body: { business_id, start (ISO), name, email, phone?, notes?, any_time?: boolean }
 *   any_time: a time typed by hand, off the slot grid (no calendar check).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const staff = await onboardingStaff();
  if (!staff) return NextResponse.json({ ok: false, error: "Atlas team only." }, { status: 403 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 }); }

  const businessId = clean(b.business_id, 40);
  const name = clean(b.name, 120);
  const email = clean(b.email, 200).toLowerCase();
  const phone = clean(b.phone, 40);
  const notes = clean(b.notes, 1000);
  const t = Date.parse(clean(b.start, 40));
  if (!/^[0-9a-f-]{36}$/i.test(businessId) || !Number.isFinite(t)) return NextResponse.json({ ok: false, error: "Pick a time." }, { status: 400 });
  if (!name || !EMAIL_RE.test(email)) return NextResponse.json({ ok: false, error: "Add the owner's name and email so they get the invite." }, { status: 400 });
  const start = new Date(t);
  if (start.getTime() < Date.now() - 5 * 60_000) return NextResponse.json({ ok: false, error: "That time has passed." }, { status: 400 });

  const { data: biz } = await staff.supabase.from("businesses").select("name").eq("id", businessId).maybeSingle();
  const clinic = (biz as { name?: string } | null)?.name ?? "your clinic";

  let calendar = false, meetUrl: string | null = null;
  if (calendarConfigured()) {
    if (!b.any_time) {
      if (!isOfferedStart(start)) return NextResponse.json({ ok: false, error: "That time isn't offered. Pick another." }, { status: 409 });
      try {
        const busy = await getBusy(new Date(t - 3600_000), new Date(t + 2 * 3600_000));
        const end = t + ONBOARD_CALL_MINUTES * 60_000;
        if (busy.some((x) => x.start < end && x.end > t)) return NextResponse.json({ ok: false, error: "That time was just taken. Pick another." }, { status: 409 });
      } catch (e) { console.error("[onboarding] busy recheck failed", e); }
    }
    try {
      const ev = await createDemoEvent({
        start, minutes: ONBOARD_CALL_MINUTES,
        summary: `Atlas onboarding · ${clinic}`,
        description: [
          `Your Atlas onboarding call for ${clinic}. We'll set up your account, connect payouts and load your treatments together.`,
          "Please join from a computer so you can share your screen, and have your treatment menu with prices handy.",
          phone ? `Phone on file: ${phone}` : "",
          notes ? `Notes: ${notes}` : "",
          `Booked by ${staff.user.email ?? "Atlas"}.`,
        ].filter(Boolean).join("\n\n"),
        attendee: { email, name },
        requestId: `onb-${businessId.slice(0, 8)}-${t}`,
      });
      calendar = true; meetUrl = ev.meetUrl;
    } catch (e) {
      console.error("[onboarding] createEvent failed", e);
      return NextResponse.json({ ok: false, error: "Google Calendar didn't take the booking. Try again, or set the time by hand and send the invite yourself." }, { status: 502 });
    }
  }

  const { error } = await staff.supabase.rpc("hub_set_kickoff", { p_business_id: businessId, p_at: start.toISOString() });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, kickoff_at: start.toISOString(), calendar, meetUrl });
}
