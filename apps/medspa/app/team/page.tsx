import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { createClient, getCachedUser } from "@atlas/core/supabase/server";
import { TeamLogin } from "@/components/team/team-login";
import { ClinicPicker, TEAM_CLINIC_COOKIE, type TeamClinic } from "@/components/team/clinic-picker";

/**
 * CP-293 · Atlas Team: the staff app's front door (native/team-shell loads this page).
 *
 * Signed out → staff sign-in. Signed in → the clinics this person works at;
 * one clinic, or the one they picked last time, opens its front desk directly.
 * ?pick=1 always shows the list (the desk's "Switch clinic" link).
 *
 * Separate from the patient app on purpose: its own name, icon and store
 * listing, so the patient app stays clean for App Review.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Atlas Team",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Atlas Team", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#F4F5F7" };

type Row = { role: string; businesses: { slug: string; name: string; logo_url: string | null; app_icon_url: string | null } | null };

export default async function Team({ searchParams }: { searchParams: { pick?: string } }) {
  const user = await getCachedUser().catch(() => null);
  if (!user) return <TeamLogin />;

  const supabase = createClient();
  const [{ data: rows }, { data: admin }] = await Promise.all([
    supabase
      .from("business_users")
      .select("role, businesses!inner(slug, name, logo_url, app_icon_url)")
      .eq("user_id", user.id)
      .in("role", ["agency_admin", "business_manager", "business_staff"])
      .not("businesses.medspa_config", "is", null),
    supabase.rpc("is_agency_admin"),
  ]);
  const mine: TeamClinic[] = ((rows ?? []) as unknown as Row[])
    .filter((r) => r.businesses)
    .map((r) => ({ slug: String(r.businesses!.slug), name: r.businesses!.name, iconUrl: r.businesses!.app_icon_url ?? r.businesses!.logo_url, role: r.role }));

  // Atlas admins can open any med spa's desk.
  let all: TeamClinic[] = [];
  if (admin === true) {
    const { data } = await supabase.from("businesses").select("slug, name, logo_url, app_icon_url").not("medspa_config", "is", null).order("name").limit(300);
    all = ((data ?? []) as { slug: string; name: string; logo_url: string | null; app_icon_url: string | null }[])
      .filter((b) => !mine.some((m) => m.slug === String(b.slug)))
      .map((b) => ({ slug: String(b.slug), name: b.name, iconUrl: b.app_icon_url ?? b.logo_url, role: "agency_admin" }));
  }
  const clinics = [...mine, ...all];

  if (searchParams.pick !== "1") {
    const last = cookies().get(TEAM_CLINIC_COOKIE)?.value;
    const remembered = last ? clinics.find((c) => c.slug === last) : undefined;
    if (remembered) redirect(`/${remembered.slug}/desk`);
    if (mine.length === 1 && all.length === 0) redirect(`/${mine[0].slug}/desk`);
  }

  return <ClinicPicker clinics={clinics} email={user.email ?? null} adminCount={all.length} />;
}
