/**
 * Home → "Educate yourself": the skin scan's doorway. CP-349: a slim white card, the same for every
 * clinic, with the scan playing on a real face (lib/educate-sample) at the side. It was a full-width
 * photo on the brand color and took over the screen.
 */
import Link from "next/link";
import { EDUCATE_SAMPLE as S } from "@/lib/educate-sample";

const W = S.width, H = S.height;
/** The first 36 points trace the face outline. */
const OVAL = S.pts.slice(0, 36).map(([x, y]) => `${x * W},${y * H}`).join(" ");
/** The part of the photo shown: hairline to chin, and as narrow as the face. Photo and points share it, so they always line up. */
const VIEW = `${W * 0.15} ${H * 0.17} ${W * 0.72} ${H * 0.7}`;
const LOOP = 7; // seconds

export function ScanCard({ href }: { href: string }) {
  return (
    <Link href={href} className="ss-card flex items-stretch overflow-hidden rounded-[20px] bg-white shadow-card ring-1 ring-line transition active:scale-[0.99]">
      <svg viewBox={VIEW} preserveAspectRatio="xMidYMid slice" className="min-h-[184px] w-[37%] max-w-[150px] shrink-0 self-stretch bg-page" aria-hidden>
        <image href={S.before} width={W} height={H} preserveAspectRatio="none" />
        <polygon points={OVAL} fill="none" stroke="white" strokeOpacity=".8" strokeWidth="3.5" strokeDasharray="8 12" className="ss-oval" />
        {S.pts.map(([x, y], i) => (
          <circle key={i} cx={x * W} cy={y * H} r="5.5" fill="white" className="ss-dot" style={{ animationDelay: `${(i % 36) * 0.025 + (i >= 36 ? 0.45 : 0)}s` }} />
        ))}
        <rect x="0" y={H * 0.17} width={W} height="5" fill="white" className="ss-sweep" />
      </svg>
      <div className="flex min-w-0 flex-1 flex-col items-start justify-center px-4 py-4">
        <h4 className="text-[18.5px] font-semibold leading-[1.18] tracking-[-0.01em]">What is your skin asking for?</h4>
        <p className="mt-1.5 text-[15px] leading-snug text-sub">One selfie gives you a skin score and what to treat first.</p>
        <span className="mt-3 inline-flex h-11 items-center whitespace-nowrap rounded-[12px] bg-black px-[18px] text-[15.5px] font-semibold text-white">Start free scan</span>
      </div>
      <style>{`
        .ss-card .ss-dot,.ss-card .ss-oval,.ss-card .ss-sweep{opacity:0;animation-duration:${LOOP}s;animation-iteration-count:infinite}
        .ss-card circle{transform-box:fill-box;transform-origin:center}
        .ss-card .ss-dot{animation-name:ss-dot;animation-timing-function:ease-out}
        .ss-card .ss-oval{animation-name:ss-oval}
        .ss-card .ss-sweep{animation-name:ss-sweep;animation-timing-function:cubic-bezier(.45,0,.55,1)}
        @keyframes ss-sweep{0%{opacity:0;transform:translateY(0)}3%{opacity:.7}25%{opacity:.7;transform:translateY(${H * 0.7}px)}28%,100%{opacity:0;transform:translateY(${H * 0.7}px)}}
        @keyframes ss-dot{0%{opacity:0;transform:scale(.2)}6%{opacity:.95;transform:none}80%{opacity:.9}92%,100%{opacity:0}}
        @keyframes ss-oval{0%,6%{opacity:0}14%,80%{opacity:1}92%,100%{opacity:0}}
        @media (prefers-reduced-motion: reduce){.ss-card *{animation:none!important}.ss-card .ss-dot,.ss-card .ss-oval{opacity:1}}
      `}</style>
    </Link>
  );
}
