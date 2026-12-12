/**
 * CP-295 · server helpers for the admin Onboarding page: who may use it, the clinic's
 * contact for the call invite, and open 45-minute onboarding-call slots.
 */
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { HOST_TZ, WEEKLY_HOURS, dayKey, zonedToUtc } from "@/lib/landing/availability";
import { ONBOARD_CALL_MINUTES, onboardingSlots, type Contact } from "@/lib/onboarding";

/** Signed-in Atlas admin or VA, or null. */
export async function onboardingStaff() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.rpc("is_agency_staff");
  return data === true ? { supabase, user } : null;
}

/** Slot starts for one HOST_TZ day where a whole onboarding call fits in the weekly hours. */
function candidates(y: number, m: number, d: number): Date[] {
  const noon = zonedToUtc(y, m, d, 12, 0, HOST_TZ);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: HOST_TZ, weekday: "short" }).format(noon));
  const out: Date[] = [];
  for (const [a, b] of WEEKLY_HOURS[wd] ?? []) {
    for (let t = a * 60; t + ONBOARD_CALL_MINUTES <= b * 60; t += 30) out.push(zonedToUtc(y, m, d, Math.floor(t / 60), t % 60, HOST_TZ));
  }
  return out;
}

export function openOnboardingSlots(busy: Array<{ start: number; end: number }>, now = new Date()) {
  return onboardingSlots(busy, { now, days: 14, candidate: candidates, dayKey: (x) => dayKey(x) });
}

/** Is this start one we offer (on the grid, inside the weekly hours)? Busy is checked separately. */
export function isOfferedStart(start: Date) {
  const k = dayKey(start);
  return candidates(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)).some((s) => s.getTime() === start.getTime());
}

/** Best guess at who to invite: the clinic's first manager, else the contact on the business. */
export async function clinicContact(businessId: string): Promise<Contact | null> {
  const admin = createAdminClient();
  const [{ data: biz }, { data: mgr }] = await Promise.all([
    admin.from("businesses").select("name, contact_info").eq("id", businessId).maybeSingle(),
    admin.from("business_users").select("user_id, created_at").eq("business_id", businessId).eq("role", "business_manager").order("created_at").limit(1),
  ]);
  if (!biz) return null;
  const ci = ((biz as { contact_info?: Record<string, unknown> | null }).contact_info ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  let name = str(ci.owner_name) || str(ci.name), email = str(ci.email), phone = str(ci.phone);
  const uid = (mgr?.[0] as { user_id?: string } | undefined)?.user_id;
  if (uid) {
    const { data } = await admin.auth.admin.getUserById(uid);
    const u = data?.user;
    if (u?.email) email = u.email;
    const meta = (u?.user_metadata ?? {}) as Record<string, unknown>;
    name = str(meta.full_name) || str(meta.name) || name;
    phone = phone || str(u?.phone);
  }
  return { name, email, phone };
}
