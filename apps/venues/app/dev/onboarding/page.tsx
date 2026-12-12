import { notFound } from "next/navigation";
import { Sidebar } from "@/components/agency/sidebar";
import { OnboardingBoard } from "@/components/agency/onboarding-board";
import { MEDSPA_ORIGIN } from "@/lib/funnel-stages";

/** CP-295 · local design preview of Admin → Onboarding with sample clinics. Not served in production. */
export const metadata = { title: "Onboarding preview", robots: { index: false, follow: false } };

export default function OnboardingPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-screen" style={{ background: "linear-gradient(180deg, #eaf3f8 0%, #f1f5f9 35%, #f8fafc 100%)" }}>
      <Sidebar role="agency_admin" />
      <main className="min-w-0 flex-1"><OnboardingBoard demo paymentLink="https://buy.stripe.com/sample" medOrigin={MEDSPA_ORIGIN} /></main>
    </div>
  );
}
