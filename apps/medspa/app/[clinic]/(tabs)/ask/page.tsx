import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AskScreen } from "@/components/ask-screen";
import { askWelcome, generalBooking } from "@/lib/ask";
import { getAskMe } from "@/lib/ask-me";
import { getClinic } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";

export const metadata = { title: "Ask" };

/** CP-342 · Ask tab. Off: an existing conversation can still be read (a reply's notification lands here); otherwise Home. */
export default async function Ask({ params }: { params: { clinic: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const patient = await getPatient(clinic);
  const me = await getAskMe(clinic, patient.signedIn);
  if (!clinic.askOn && !me.thread) redirect(`/${clinic.slug}`);
  const booking = generalBooking(clinic);
  return (
    <Suspense>
      <AskScreen slug={clinic.slug} clinicId={clinic.id} clinicName={clinic.name} iconUrl={clinic.appIconUrl} phone={clinic.phone ?? booking.phone} booking={booking}
        welcome={askWelcome(clinic)} on={clinic.askOn} agreed={me.agreed}
        patient={{ signedIn: patient.signedIn, userId: patient.userId, name: patient.fullName, phone: patient.phone }} />
    </Suspense>
  );
}
