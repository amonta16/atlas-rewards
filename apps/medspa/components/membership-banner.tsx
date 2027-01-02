/**
 * Home → the membership banner (CP-349): the glass crown from the demo film on the clinic's own
 * gradient (card-sheen, never the film's ribbed glass: that look is Atlas's, not the clinic's),
 * with the real starting price on the button.
 */
import Link from "next/link";
import { bannerButton, bannerTitle, type MedspaPlan } from "@/lib/plans";

const CROWN = "M4 8l4 4 4-7 4 7 4-4-1.5 10.5h-13z";

/** A glass tube: a see-through body, and a bright rim along its upper left edge. */
function GlassCrown({ className }: { className: string }) {
  return (
    <svg viewBox="2 3 20 17.5" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <defs>
        <linearGradient id="mb-glass" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#fff" stopOpacity=".62" /><stop offset="1" stopColor="#fff" stopOpacity=".26" /></linearGradient>
        <mask id="mb-rim" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <path d={CROWN} stroke="#fff" strokeWidth="1.15" />
          <path d={CROWN} stroke="#000" strokeWidth="1.13" transform="translate(.13 .17)" />
        </mask>
      </defs>
      <path d={CROWN} stroke="url(#mb-glass)" strokeWidth="1.15" />
      <path d={CROWN} stroke="#fff" strokeWidth="1.3" strokeOpacity=".95" mask="url(#mb-rim)" />
    </svg>
  );
}

export function MembershipBanner({ href, clinicName, plans, isMember }: { href: string; clinicName: string; plans: MedspaPlan[]; isMember: boolean }) {
  return (
    <Link href={href} className="card-sheen relative mx-5 mt-4 block overflow-hidden rounded-[22px] px-[22px] py-[26px] text-white transition active:scale-[0.99]">
      <GlassCrown className="mb-crown absolute left-[212px] top-3 w-[168px]" />
      <div className="relative">
        <h3 className="max-w-[200px] whitespace-pre-line text-[25px] font-semibold leading-[1.14] tracking-[-0.02em]">{bannerTitle(clinicName, isMember)}</h3>
        <p className="mt-2 max-w-[186px] text-[16px] leading-snug text-white/90">{isMember ? "Everything included, in one place." : "Treatments every month, plus member perks."}</p>
        <span className="mt-[18px] inline-flex h-12 items-center rounded-[13px] bg-white px-5 text-[16px] font-semibold text-ink">{bannerButton(plans, isMember)}</span>
      </div>
      <style>{`
        .mb-crown{transform:rotate(4deg);animation:mb-float 7s ease-in-out infinite alternate}
        @keyframes mb-float{to{transform:rotate(0deg) translateY(6px)}}
        @media (prefers-reduced-motion: reduce){.mb-crown{animation:none}}
      `}</style>
    </Link>
  );
}
