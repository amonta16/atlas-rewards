import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@atlas/core/supabase/server";
import { DEMO_COOKIE } from "@/lib/patient";
import { DEMO_ORDERS_COOKIE, DEMO_REVIEW_COOKIE } from "@/lib/orders";
import { DEMO_VOUCHERS_COOKIE } from "@/lib/vouchers";
import { CLINIC_COOKIE } from "@/lib/remember";
import { DEMO_SAVES_COOKIE } from "@/lib/save-keys";

export const dynamic = "force-dynamic";

/**
 * Sign out, then land back on the same clinic as a guest.
 * CP-293: ?next=/team (the Atlas Team app) lands on its sign-in instead and forgets the picked clinic.
 */
export async function GET(req: NextRequest) {
  const clinic = req.cookies.get(CLINIC_COOKIE)?.value;
  const team = req.nextUrl.searchParams.get("next") === "/team";
  try { await createClient().auth.signOut(); } catch { /* already signed out */ }
  const res = NextResponse.redirect(new URL(team ? "/team" : clinic ? `/${clinic}` : "/find", req.url));
  if (team) res.cookies.set("atlas_team_clinic", "", { path: "/", maxAge: 0 });
  // Example clinic: signing out resets the whole demo (points, orders, vouchers, review, saves).
  for (const name of [DEMO_COOKIE, DEMO_ORDERS_COOKIE, DEMO_REVIEW_COOKIE, DEMO_VOUCHERS_COOKIE, DEMO_SAVES_COOKIE]) res.cookies.set(name, "", { path: "/", maxAge: 0 });
  return res;
}
