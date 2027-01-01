import { getClinic } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";
import { getRewardStates } from "@/lib/reward-windows";
import { GateProvider } from "@/components/gate";
import { TabBar } from "@/components/chrome";
import { NotifyAfterSignIn } from "@/components/notifications";
import { ClinicIconOffer } from "@/components/clinic-icon";
import { ReferralCapture } from "@/components/referral-capture";

/** The five-tab app (Home · Shop · Scan · Rewards · Profile). Login lives outside it. */
export default async function TabsLayout({ children, params }: { children: React.ReactNode; params: { clinic: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const patient = await getPatient(clinic);
  const canRedeem = Object.values(await getRewardStates(clinic, patient)).some((s) => s.open);
  return (
    <div className="relative mx-auto min-h-[100dvh] max-w-md bg-white">
    <GateProvider slug={clinic.slug} signedIn={patient.signedIn}>
      {clinic.preview && (
        <div className="bg-ink px-4 py-1.5 text-center text-[12px] font-semibold tracking-[0.02em] text-white">
          Preview · not live yet
        </div>
      )}
      <main style={{ paddingBottom: "calc(5.5rem + env(safe-area-inset-bottom, 0px))" }}>{children}</main>
      <ReferralCapture slug={clinic.slug} clinicId={clinic.id} signedIn={patient.signedIn} demo={clinic.isExample && clinic.id === "example"} />
      {!clinic.preview && <NotifyAfterSignIn clinicId={clinic.id} clinicName={clinic.name} slug={clinic.slug} demo={clinic.isExample && clinic.id === "example"} signedIn={patient.signedIn} />}
      {!clinic.isExample && <ClinicIconOffer key={clinic.slug} slug={clinic.slug} clinicName={clinic.name} iconUrl={clinic.appIconUrl} joined={!!patient.membershipId} />}
      <TabBar slug={clinic.slug} dot={canRedeem ? "rewards" : null} />
    </GateProvider>
    </div>
  );
}
