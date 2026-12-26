import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFrame } from "@/components/agency/admin-frame";

export const dynamic = "force-dynamic";

export default async function AgencyLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // CP-62: figure out the agency role so the sidebar can hide the tabs a VA
  // isn't allowed to see (Analytics, Pipeline, Team, Settings).
  const { data: roleRows } = await supabase
    .from("business_users").select("role")
    .eq("user_id", user.id)
    .in("role", ["agency_admin", "agency_va"])
    .limit(2);
  const roles = (roleRows ?? []).map(r => r.role as string);
  const agencyRole: "agency_admin" | "agency_va" =
    roles.includes("agency_admin") ? "agency_admin" : "agency_va";

  return (
    <AdminFrame role={agencyRole}>{children}</AdminFrame>
  );
}
