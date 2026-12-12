import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingBoard } from "@/components/agency/onboarding-board";
import { MEDSPA_ORIGIN } from "@/lib/funnel-stages";

/**
 * /agency/onboarding — CP-295. New clients from paid to live: the steps (most tick
 * themselves), how to do each one, booking the onboarding call for them and owner invite
 * links. Atlas admins and VAs. Data and access: the CP-294 hub RPCs.
 * Payment link: ONBOARDING_PAYMENT_LINK (falls back to STRIPE_FOUNDING_CHECKOUT_URL).
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Onboarding · Atlas" };

export default async function OnboardingPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: staff } = await supabase.rpc("is_agency_staff");
  if (staff !== true) redirect("/agency");
  const paymentLink = process.env.ONBOARDING_PAYMENT_LINK || process.env.STRIPE_FOUNDING_CHECKOUT_URL || null;
  return <OnboardingBoard paymentLink={paymentLink} medOrigin={MEDSPA_ORIGIN} />;
}
