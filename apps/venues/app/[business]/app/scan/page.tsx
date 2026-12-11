import { notFound } from "next/navigation";
import { createClient, getCachedUser } from "@/lib/supabase/server";
import { sendToLogin } from "@/lib/app-auth";
import { getBusinessBySlug, getMyMembership } from "@/lib/data/customer-app";
import { ScanClient } from "@/components/customer/scan-client";
import { CheckinCountdownChip } from "@/components/customer/checkin-countdown-chip";
// CP-99: the daily spin lives on the Check-in tab too — right where the
// check-in just happened (it moved out of the header quick actions).
import { DailySpinButton } from "@/components/customer/daily-spin-button";
// CP-193: med spa Scan screen.
import { isMedspaApp } from "@/lib/medspa-app/route";
import { MedspaScan } from "@/components/medspa-app/scan-screen";

export const dynamic = "force-dynamic";

export default async function ScanTab({ params }: { params: { business: string } }) {
  // CP-89: request-memoized — dedupes with the app layout's fetches.
  const business = await getBusinessBySlug(params.business);
  if (!business) notFound();
  if (isMedspaApp(business)) return <MedspaScan business={business} membership={await getMyMembership(business.id)} />;
  const supabase = createClient();
  const mem = await getMyMembership(business.id);

  const user = await getCachedUser();
  if (!user) sendToLogin(params.business);
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();

  return (
    <>
      {/* CP-52.4: header now global (app shell) — removed the per-tab copy. */}
      {/* CP-39: subtle countdown chip above the QR — small enough to
          stay deferential to the QR (which is the hero), informative
          enough to answer "can I scan now?" at a glance. */}
      <CheckinCountdownChip
        businessId={business.id}
        membershipId={mem?.id ?? null}
        primary={business.brand_colors.primary}
      />
      <ScanClient business={business} membership={mem} fullName={profile?.full_name ?? user.email ?? "Member"} />
      {/* CP-99: spin the wheel right after checking in — full-width card
          (renders its own px-4 wrapper; cooldown-aware). */}
      {mem?.id && <DailySpinButton business={business} membershipId={mem.id} />}
      <div className="pb-4" />
    </>
  );
}
