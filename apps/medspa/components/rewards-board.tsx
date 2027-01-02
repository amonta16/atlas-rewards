"use client";
/**
 * Rewards tab, the two lower halves:
 *   RewardsBoard  · two-up reward cards (points pill, Locked / Redeem), detail sheet, See more
 *   NeedMorePoints · the ways to earn, each with a "+N points" pill in the spa's dark shade
 * Tiles, pills and rows tint from the spa's brand color (lib/brand-tone.ts), not fixed grey.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { optimizedUrl } from "@atlas/core/img";
import type { ClinicReward } from "@/lib/clinic";
import { EarnedOverlay } from "./earned-overlay";
import { useGate } from "./gate";
import { IcBack, IcBag, IcCheck, IcGoogle, IcLock, IcNext, IcPeople, IcQr } from "./icons";
import { Portal } from "./portal";
import { RedeemButton } from "./redeem-button";
import type { RewardState } from "@/lib/reward-state";
import { priceLabel } from "@/lib/plans";
import { cardFor, glide, heroFor } from "./glide";

export function RewardsBoard({ slug, rewards, states, points, signedIn }: { slug: string; rewards: ClinicReward[]; states: Record<string, RewardState>; points: number; signedIn: boolean }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<ClinicReward | null>(null);
  // Glide: the tile grows into its sheet, and the sheet folds back into the tile.
  const [glided, setGlided] = useState(false);
  const show = (r: ClinicReward, tile: Element) => glide({
    dir: "forward", still: true, from: tile, to: () => heroFor(`r:${r.id}`),
    update: () => flushSync(() => { setGlided("startViewTransition" in document); setOpen(r); }),
  });
  const hide = () => {
    if (!open) return;
    const key = `r:${open.id}`;
    glide({ dir: "back", still: true, from: heroFor(key), to: () => cardFor(key), update: () => flushSync(() => setOpen(null)) });
  };
  if (!rewards.length) return <p className="py-14 text-center text-[16.5px] text-sub">Rewards are coming soon.</p>;
  return (
    <section className="pt-7">
      <div className="flex items-baseline justify-between px-5">
        <h2 className="text-[22px] font-semibold tracking-[-0.015em]">Rewards</h2>
        <button type="button" onClick={() => setAll((v) => !v)} className="flex items-center gap-0.5 text-[14.5px] font-medium">
          {all ? "See less" : "See more"} <IcNext className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      </div>
      <div className={all ? "mt-3 grid grid-cols-2 gap-3 px-5" : "no-scrollbar mt-3 flex gap-3 overflow-x-auto px-5 pb-1"}>
        {rewards.map((r) => <Tile key={r.id} r={r} s={states[r.id]} wide={!all} onOpen={(tile) => show(r, tile)} />)}
      </div>
      {open && <RewardPage slug={slug} r={open} s={states[open.id]} points={points} signedIn={signedIn} glided={glided} onClose={hide} />}
    </section>
  );
}

function Tile({ r, s, wide, onOpen }: { r: ClinicReward; s: RewardState; wide: boolean; onOpen: (tile: Element) => void }) {
  const unlocked = s.open;
  return (
    <button type="button" id={r.id} data-glide-key={`r:${r.id}`} onClick={(e) => onOpen(e.currentTarget)} className={`${wide ? "w-[calc(50%-6px)] shrink-0" : ""} scroll-mt-24 overflow-hidden rounded-[14px] text-center transition active:scale-[0.99] ${unlocked ? "bg-white shadow-card ring-1 ring-line" : "bg-[var(--p-soft)]"}`}>
      <div data-glide="media" className="relative aspect-[5/4] overflow-hidden bg-[var(--p-tint)]">
        {r.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedUrl(r.image_url, 340)} alt="" className={`h-full w-full object-cover ${unlocked ? "" : "opacity-80 saturate-[.55]"}`} loading="lazy" />
        )}
        {s.label && !s.expired && <ExpiryLabel text={s.label} className="left-2 top-2 px-2 py-[3px] text-[11.5px]" />}
      </div>
      <div className="flex min-h-[76px] flex-col items-center px-2.5 pb-2 pt-2.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--p-tint)] px-2.5 py-[3px] text-[12px] font-bold uppercase tracking-[0.06em] text-[color:var(--p-ink)]">
          {!unlocked && <IcLock className="h-3 w-3" strokeWidth={2} />}{r.point_cost.toLocaleString("en-US")} points
        </span>
        <p data-glide="title" className="mt-2 line-clamp-2 w-fit text-[15px] font-medium leading-snug">{r.name}</p>
      </div>
      <p className={`border-t py-2 text-[14px] font-medium ${unlocked ? "border-line font-semibold text-ink" : "border-[var(--p-tint)] text-sub"}`}>{unlocked ? "Redeem" : s.expired ? "Expired" : "Locked"}</p>
    </button>
  );
}

/** CP-336: on the photo, worded on the clinic's clock. */
function ExpiryLabel({ text, className }: { text: string; className: string }) {
  return <span className={`absolute rounded-full bg-black/60 font-semibold uppercase tracking-[0.04em] text-white ${className}`}>{text}</span>;
}

/** One reward as a page over the tab: Back, one white card, the two choices. */
function RewardPage({ slug, r, s, points, signedIn, glided, onClose }: { slug: string; r: ClinicReward; s: RewardState; points: number; signedIn: boolean; glided: boolean; onClose: () => void }) {
  const short = Math.max(0, r.point_cost - points);
  const ready = !signedIn || s.open;
  const days = r.expires_after_days;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[data-redeem-dialog]")) onClose(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <Portal>
      {/* When it grew out of its tile, the glide moves it; the CSS slide-up is the fallback. */}
      <div data-glide-hero={`r:${r.id}`} data-glide="scrim" className={`fixed inset-0 z-[55] bg-black/45 ${glided ? "" : "animate-fade"}`}>
        <div role="dialog" aria-modal aria-label={r.name} data-glide="sheet" className={`absolute inset-0 mx-auto max-w-md overflow-y-auto bg-[#F4F5F6] ${glided ? "" : "animate-sheet"}`} style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))" }}>
          <header className="sticky top-0 z-10 grid h-[60px] grid-cols-[1fr_auto_1fr] items-center bg-[#F4F5F6] px-5" style={{ paddingTop: "env(safe-area-inset-top, 0px)", boxSizing: "content-box" }}>
            <button type="button" autoFocus onClick={onClose} className="flex h-11 items-center gap-0.5 justify-self-start pr-3 text-[14.5px] font-medium text-sub"><IcBack className="h-4 w-4" strokeWidth={2} />Back</button>
            <p className="text-[18.5px] font-semibold tracking-[-0.01em]">Rewards</p>
          </header>
          <div className="mx-5 mt-1 overflow-hidden rounded-[18px] bg-white shadow-[0_18px_40px_-28px_rgba(23,27,38,.5)]">
            <div data-glide="media" className="relative aspect-[16/10] bg-page">
              {r.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={optimizedUrl(r.image_url, 800)} alt="" className={`h-full w-full object-cover ${s.expired ? "opacity-80 saturate-[.55]" : ""}`} />
              )}
              {s.label && <ExpiryLabel text={s.label} className="left-3 top-3 px-3 py-1.5 text-[13px]" />}
            </div>
            <div className="px-5 pb-5 pt-5">
              <h2 data-glide="title" className="w-fit text-[24px] font-semibold leading-tight tracking-[-0.015em]">{r.name}</h2>
              {r.description && <p className="mt-2 text-[16px] leading-snug text-sub">{r.description}</p>}
              {s.price && (
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="sr-only">Your price</span><span className="text-[24px] font-semibold tabular-nums">{priceLabel(s.price.now)}</span>
                  <span className="sr-only">, down from</span><s className="text-[16.5px] tabular-nums text-sub">{priceLabel(s.price.was)}</s>
                </p>
              )}
              <p className="mt-3 text-[15px] font-medium">{r.point_cost.toLocaleString("en-US")} points</p>
              {days && !s.label ? <p className="mt-1 text-[14.5px] text-sub">Once you unlock it, you have {days} {days === 1 ? "day" : "days"} to redeem it.</p> : null}
              {r.terms && <p className="mt-2 text-[14px] leading-snug text-faint">{r.terms}</p>}
              {s.expired && <p className="mt-4 rounded-[12px] bg-[var(--p-soft)] px-5 py-3 text-[15.5px] leading-snug">Your {points.toLocaleString("en-US")} points are safe. Earn more points and this reward unlocks again.</p>}
              <div className="mt-5 space-y-2.5">
                {!s.expired && <RedeemButton slug={slug} rewardId={r.id} reward={r.name} cost={r.point_cost} points={points} ready={ready}
                  label={ready ? "Redeem Reward now" : `${short.toLocaleString("en-US")} more points to unlock`} className="btn-ink" />}
                <button type="button" onClick={onClose} className="btn-ghost">{ready && signedIn ? "Keep my points" : "Back to rewards"}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}

export function NeedMorePoints({ slug, codeHref, clinicName, rate, visit, review, referral, reviewUrl, memberCode, reviewDone, demo }: {
  slug: string; /** Where the check-in code is: Profile, or the Scan tab. */ codeHref: string; clinicName: string; rate: number; visit: number; review: number; referral: number; reviewUrl: string | null; memberCode: string | null; reviewDone: boolean; demo: boolean;
}) {
  const { require } = useGate();
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(reviewDone);
  const [pending, setPending] = useState(false);
  const [earned, setEarned] = useState(0);
  const [copied, setCopied] = useState(false);
  const pendKey = `ms_review_${slug}`;
  useEffect(() => { try { if (localStorage.getItem(pendKey)) setPending(true); } catch { /* fine */ } }, [pendKey]);

  async function refer() {
    const url = `${window.location.origin}/${slug}${memberCode ? `?ref=${encodeURIComponent(memberCode)}` : ""}`;
    const text = `Join me at ${clinicName}. Get the app:`;
    if (navigator.share) { navigator.share({ title: clinicName, text, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt("Copy your link", url); }
  }
  function startReview() {
    if (reviewUrl) window.open(reviewUrl, "_blank", "noopener,noreferrer");
    setErr(null); setAsk(true);
  }
  async function submitReview() {
    const res = await fetch(`/api/${slug}/review`, { method: "POST" }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { earned?: number; pending?: boolean; error?: string } | undefined;
    if (data?.earned) { setAsk(false); setDone(true); setEarned(data.earned); return; }
    if (data?.pending) { setAsk(false); setPending(true); try { localStorage.setItem(pendKey, "1"); } catch { /* fine */ } return; }
    setErr(data?.error ?? "No connection. Please try again.");
  }

  const rowCls = "flex w-full items-center gap-3.5 rounded-[14px] bg-[var(--p-soft)] px-4 py-4 text-left";
  const body = (Icon: React.ReactNode, title: string, sub: string | null, right: React.ReactNode) => (
    <>
      <span className="grid h-7 w-7 shrink-0 place-items-center">{Icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-medium leading-tight">{title}</span>{sub && <span className="mt-0.5 block text-[13.5px] leading-tight text-sub">{sub}</span>}</span>
      {right}
    </>
  );

  return (
    <section className="px-5 pb-6 pt-8">
      <h2 className="text-[22px] font-semibold tracking-[-0.015em]">Need more points?</h2>
      <div className="mt-4 space-y-2.5">
        {referral > 0 && <button type="button" className={rowCls} onClick={() => require(refer)}>{body(<IcPeople className="h-6 w-6" />, "Refer a friend", copied ? "Link copied" : null, <span className="pill-ink">+{referral} points</span>)}</button>}
        {rate > 0 && <Link href={`/${slug}/shop?tab=browse`} className={rowCls}>{body(<IcBag className="h-6 w-6" />, "Make a purchase", `${rate === 1 ? "1 point" : `${rate} points`} per $1 spent`, <span className="pill-ink">+{rate} {rate === 1 ? "point" : "points"}</span>)}</Link>}
        {review > 0 && reviewUrl && (
          <button type="button" disabled={done || pending} className={rowCls} onClick={() => require(startReview)}>
            {body(<IcGoogle className="h-6 w-6" />, "Review on Google", done ? `${review} points added` : pending ? "The desk is confirming it" : null,
              done ? <span className="inline-flex h-[30px] items-center gap-1 rounded-full bg-emerald-50 px-3 text-[13.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200">Done <IcCheck className="h-3.5 w-3.5" /></span>
              : pending ? <span className="inline-flex h-[30px] items-center rounded-full bg-amber-50 px-3 text-[13.5px] font-semibold text-amber-800">Pending</span>
              : <span className="pill-ink">+{review} points</span>)}
          </button>
        )}
        {visit > 0 && <Link href={codeHref} className={rowCls}>{body(<IcQr className="h-6 w-6" />, "Visit our clinic", "Scan to earn", <span className="pill-ink">+{visit} points</span>)}</Link>}
      </div>

      {ask && (
        <Portal><div className="fixed inset-0 z-[60] grid animate-fade place-items-center bg-black/45 px-6" onClick={() => setAsk(false)}>
          <div role="dialog" aria-modal className="w-full max-w-[340px] animate-rise rounded-[24px] bg-white p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <IcGoogle className="mx-auto h-9 w-9" />
            <h2 className="mt-3 text-[23px] font-semibold leading-tight">Did you post your review?</h2>
            <p className="mt-2 text-[15.5px] text-sub">{demo ? `Thanks for helping ${clinicName}. Your ${review} points are ready.` : `Thanks for helping ${clinicName}. The desk checks it, then your ${review} points land here.`}</p>
            {err && <p className="mt-3 text-[15px] text-red-600">{err}</p>}
            <button type="button" className="btn-ink mt-5" onClick={submitReview}>Yes, I posted it</button>
            <button type="button" className="mt-2 h-11 w-full text-[16px] font-medium text-sub" onClick={() => setAsk(false)}>Not yet</button>
          </div>
        </div></Portal>
      )}
      {earned > 0 && <EarnedOverlay points={earned} clinic={clinicName} onDone={() => { setEarned(0); router.refresh(); }} />}
    </section>
  );
}
