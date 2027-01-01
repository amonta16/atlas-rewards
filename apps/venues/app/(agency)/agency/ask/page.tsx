import { redirect } from "next/navigation";
import { AskClinics, type AskClinicRow } from "@/components/agency/ask-clinics";
import { createClient } from "@/lib/supabase/server";

/**
 * /agency/ask — CP-342 · The Ask tab across every med spa: turn it on, what it costs, and patients still
 * waiting for a reply. Counts only, never what anyone wrote. agency_admin only, checked here and again in
 * ask_admin_overview() and ask_set().
 */
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function AskPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roleRows } = await supabase.from("business_users").select("role").eq("user_id", user.id).eq("role", "agency_admin").limit(1);
  if (!roleRows?.length) redirect("/agency");
  const { data, error } = await supabase.rpc("ask_admin_overview");

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Ask Tab</h1>
      <p className="mt-3 max-w-3xl text-sm text-slate-600">
        Patients ask about treatments and prices, an AI answers from the clinic&apos;s own menu, and anything about their health goes to the clinic&apos;s
        Messages. Every clinic has it as soon as it has a photo, a phone number and a menu. It takes the place of the Scan tab, and the check-in code
        moves to Profile. You can turn it off here, and the clinic can in App Builder.
      </p>
      <div className="mt-4 max-w-3xl rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <b>Still to do for real clinics:</b> have a lawyer check the AI notice, the privacy policy and California&apos;s rules for AI in clinics, and get the
        OK of the person in the welcome photo.
      </div>
      {error ? <p role="alert" className="mt-6 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">The list didn&apos;t load. Refresh the page to try again.</p>
        : <AskClinics initial={(data ?? []) as AskClinicRow[]} origin={process.env.MEDSPA_APP_ORIGIN || "https://med.atlas-engine.app"} />}
    </div>
  );
}
