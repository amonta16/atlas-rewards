/**
 * CP-352 · The points card at the top of Rewards: the black of "Ready to redeem" with a faint glow in the
 * clinic's own color. Only the points and who they belong to (Andrew: no metal, no progress).
 */
import Link from "next/link";
import type { Patient } from "@/lib/patient";

export function PointsCard({ slug, clinicName, patient }: { slug: string; clinicName: string; patient: Patient }) {
  return (
    <div className="card-night flex min-h-[200px] flex-col justify-between gap-6 rounded-[20px] px-[22px] pb-5 pt-6 text-white">
      <div>
        <p className="text-[64px] font-semibold leading-[0.95] tracking-[-0.045em] tabular-nums">{patient.points.toLocaleString("en-US")}</p>
        <p className="mt-1.5 text-[16px] font-medium text-white/90">points</p>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[16.5px] font-semibold leading-tight">{patient.signedIn ? (patient.fullName ?? "Member") : "Guest"}</p>
          <p className="mt-1 text-[14.5px] leading-tight text-white/80">{clinicName}</p>
        </div>
        {patient.isMember
          ? <span className="max-w-[45%] shrink-0 truncate rounded-full bg-white px-3 py-1.5 text-[13.5px] font-bold text-ink">{patient.planName ?? "Member"}</span>
          : !patient.signedIn && <Link href={`/${slug}/login?next=/${slug}/rewards`} className="grid h-11 shrink-0 place-items-center rounded-full bg-white px-5 text-[15px] font-semibold text-ink">Sign in</Link>}
      </div>
    </div>
  );
}
