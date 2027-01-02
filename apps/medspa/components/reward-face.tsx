/**
 * CP-351 · What a reward box shows, on Rewards and on Home: a tall photo, the points, the name, and a strip
 * that says "Ready to redeem" or how many points are left. White, grey and black for every clinic.
 */
import { optimizedUrl } from "@atlas/core/img";
import type { ClinicReward } from "@/lib/clinic";
import { percentOf, type RewardState } from "@/lib/reward-state";
import { IcLock } from "./icons";

export const REWARD_BOX = "flex flex-col overflow-hidden rounded-[20px] bg-white text-center ring-1 ring-line shadow-[0_14px_26px_-20px_rgba(20,24,32,.45)]";

export function RewardFace({ r, s, points }: { r: ClinicReward; s: RewardState; points: number }) {
  const left = Math.max(0, r.point_cost - points);
  return (
    <>
      {/* Products shot on white melt into the grey, so they don't look cut out. */}
      <div data-glide="media" className="relative aspect-square w-full shrink-0 overflow-hidden bg-[#EDEFF1]">
        {r.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedUrl(r.image_url, 400)} alt="" className={`h-full w-full object-cover mix-blend-multiply ${s.expired ? "opacity-70 saturate-[.55]" : ""}`} loading="lazy" />
        )}
        {s.label && !s.expired && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-[3px] text-[11.5px] font-semibold uppercase tracking-[0.04em] text-white">{s.label}</span>}
      </div>
      <div className="flex w-full flex-1 flex-col items-center px-2.5 pb-3.5 pt-3.5">
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#E9EBED] px-3 py-1 text-[12.5px] font-bold uppercase tracking-[0.06em] text-ink">
          {!s.open && <IcLock className="h-3 w-3" strokeWidth={2} />}{r.point_cost.toLocaleString("en-US")} points
        </span>
        <p data-glide="title" className="mt-2.5 line-clamp-2 w-fit text-[16.5px] font-semibold leading-[1.25] tracking-[-0.01em]">{r.name}</p>
      </div>
      <div className={`flex min-h-[54px] w-full flex-col justify-center px-2.5 text-[14px] ${s.open ? "bg-ink font-semibold text-white" : "bg-[#F1F3F5] font-medium text-sub"}`}>
        {s.open ? "Ready to redeem" : s.expired ? "Expired" : left > 0 ? (
          <>
            <span aria-hidden className="mb-1.5 block h-1.5 overflow-hidden rounded-full bg-[#DDE0E4]"><span className="block h-full rounded-full bg-ink" style={{ width: `${percentOf(points, r.point_cost)}%` }} /></span>
            <span className="whitespace-nowrap tabular-nums">{left.toLocaleString("en-US")} {left === 1 ? "point" : "points"} to go</span>
          </>
        ) : "Locked"}
      </div>
    </>
  );
}
