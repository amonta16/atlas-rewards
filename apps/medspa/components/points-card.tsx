/**
 * CP-351 · The points card at the top of Rewards: brushed metal in the clinic's own color, with how close
 * the patient is to the next reward. The one place on this tab that carries the brand.
 */
import Link from "next/link";
import type { ClinicReward } from "@/lib/clinic";
import type { Patient } from "@/lib/patient";
import { progressTo } from "@/lib/reward-state";

export function PointsCard({ slug, clinicName, patient, rewards }: { slug: string; clinicName: string; patient: Patient; rewards: ClinicReward[] }) {
  const { next, left, percent } = progressTo(rewards, patient.points);
  return (
    <div className="card-metal flex aspect-[1.66] flex-col justify-between gap-3 rounded-[18px] px-[21px] py-5">
      <div>
        <p className="text-[42px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{patient.points.toLocaleString("en-US")}</p>
        <p className="mt-0.5 text-[15px] font-medium">points</p>
      </div>
      {rewards.length > 0 && (
        <div>
          <span aria-hidden className="block h-[7px] overflow-hidden rounded-full bg-[rgba(10,16,24,.2)]"><span className="block h-full rounded-full bg-[#0f151e]" style={{ width: `${percent}%` }} /></span>
          <p className="mt-1.5 flex justify-between gap-4 text-[14px] font-semibold">
            <span className="shrink-0 tabular-nums">{next ? `${left.toLocaleString("en-US")} ${left === 1 ? "point" : "points"} to go` : "You have enough for any reward"}</span>
            {next && <span className="min-w-0 truncate">{next.name}</span>}
          </p>
        </div>
      )}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[16.5px] font-semibold leading-tight">{patient.signedIn ? (patient.fullName ?? "Member") : "Guest"}</p>
          <p className="mt-1 text-[12.5px] font-bold uppercase leading-tight tracking-[0.15em]">{clinicName}</p>
        </div>
        {patient.isMember
          ? <span className="max-w-[45%] shrink-0 truncate rounded-full bg-white px-3 py-1.5 text-[13.5px] font-bold text-ink">{patient.planName ?? "Member"}</span>
          : !patient.signedIn && <Link href={`/${slug}/login?next=/${slug}/rewards`} className="grid h-11 shrink-0 place-items-center rounded-full bg-white px-5 text-[15px] font-semibold text-ink">Sign in</Link>}
      </div>
    </div>
  );
}
