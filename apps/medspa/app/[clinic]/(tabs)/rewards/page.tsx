import { cookies } from "next/headers";
import { getClinic } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";
import { PointsCard } from "@/components/points-card";
import { TopBar } from "@/components/chrome";
import { VoucherRow } from "@/components/redeem-button";
import { getRewardStates } from "@/lib/reward-windows";
import { getVouchers } from "@/lib/vouchers";
import { getSavedGifts } from "@/lib/gifts";
import { GiftRow } from "@/components/gift-code";
import { NeedMorePoints, RewardsBoard } from "@/components/rewards-board";
import { DEMO_REVIEW_COOKIE } from "@/lib/orders";

export default async function Rewards({ params }: { params: { clinic: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const patient = await getPatient(clinic);
  const demo = clinic.isExample && clinic.id === "example";
  const [vouchers, gifts] = patient.signedIn ? await Promise.all([getVouchers(clinic), getSavedGifts(clinic)]) : [[], []];
  const states = await getRewardStates(clinic, patient);

  return (
    <>
      <TopBar slug={clinic.slug} title="Rewards" />

      <section className="px-5 pt-1">
        <PointsCard slug={clinic.slug} clinicName={clinic.name} patient={patient} rewards={clinic.rewards} />
      </section>

      {vouchers.length + gifts.length > 0 && (
        <section className="mt-6 px-5">
          <h2 className="text-[22px] font-semibold tracking-[-0.015em]">Ready to use</h2>
          <div data-glide-list className="mt-3 space-y-3">
            {gifts.map((g) => <GiftRow key={g.saved_id} title={g.gift_reward_name ?? g.title} code={g.redeem_code} expiresAt={g.expires_at} />)}
            {vouchers.map((v) => <VoucherRow key={v.id} reward={v.reward_name} code={v.code} expiresAt={v.expires_at} />)}
          </div>
        </section>
      )}

      <RewardsBoard states={states} slug={clinic.slug} rewards={clinic.rewards} points={patient.points} signedIn={patient.signedIn} />

      <NeedMorePoints
        slug={clinic.slug} codeHref={`/${clinic.slug}/${clinic.askOn ? "profile?code=1" : "scan"}`} clinicName={clinic.name} rate={clinic.pointsPerDollar} visit={clinic.visitPoints}
        review={clinic.reviewPoints} referral={clinic.referralPoints} reviewUrl={clinic.googleReviewUrl}
        memberCode={patient.memberCode} demo={demo} reviewDone={demo && !!cookies().get(DEMO_REVIEW_COOKIE)?.value}
      />
    </>
  );
}
