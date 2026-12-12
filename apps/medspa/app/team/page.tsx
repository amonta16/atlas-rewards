import { redirect } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { createClient, getCachedUser } from "@atlas/core/supabase/server";
import { TeamLogin } from "@/components/team/team-login";
import { HubHome } from "@/components/team/hub";

/**
 * CP-293 · Atlas Team: the staff app's front door (native/team-shell loads this page).
 * CP-294 · it is now the hub: Atlas sees Chats / Clinics across every client; a clinic's
 * team sees its group chat with Atlas, its content pool and its front desk.
 * CP-295 · onboarding steps moved to the admin dashboard (/agency/onboarding).
 *
 * Signed out → staff sign-in. Clinic staff with one clinic open that clinic directly
 * (?pick=1 always shows the list).
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Atlas Team",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Atlas Team", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#F4F5F7" };

const TABS = ["chats", "clinics"] as const;

export default async function Team({ searchParams }: { searchParams: { pick?: string; tab?: string } }) {
  const user = await getCachedUser().catch(() => null);
  if (!user) return <TeamLogin />;

  const supabase = createClient();
  const [{ data: atlas }, { data: rows }] = await Promise.all([
    supabase.rpc("is_agency_staff"),
    supabase.from("business_users").select("businesses!inner(slug)").eq("user_id", user.id).in("role", ["business_manager", "business_staff"]),
  ]);
  const mine = ((rows ?? []) as unknown as { businesses: { slug: string } | null }[]).map((r) => r.businesses?.slug).filter(Boolean) as string[];
  if (atlas !== true && mine.length === 1 && searchParams.pick !== "1") redirect(`/team/c/${mine[0]}`);

  const tab = TABS.find((t) => t === searchParams.tab) ?? "chats";
  return <HubHome mode={{ demo: false }} initialTab={tab} />;
}
