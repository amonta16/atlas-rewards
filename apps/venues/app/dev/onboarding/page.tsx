import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/agency/admin-frame";
import { OnboardingBoard } from "@/components/agency/onboarding-board";
import { MEDSPA_ORIGIN } from "@/lib/funnel-stages";

/** CP-295 · local design preview of Admin → Onboarding with sample clinics. Not served in production. */
export const metadata = { title: "Onboarding preview", robots: { index: false, follow: false } };

export default function OnboardingPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <AdminFrame role="agency_admin"><OnboardingBoard demo checkout paymentLink={null} medOrigin={MEDSPA_ORIGIN} /></AdminFrame>
  );
}
