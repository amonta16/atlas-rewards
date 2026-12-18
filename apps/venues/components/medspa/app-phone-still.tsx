/**
 * components/medspa/app-phone-still.tsx — CP-284 · a still phone showing the owner's OWN app (their logo,
 * photo, brand color and first treatments, from the preview), tilted in 3D with CSS. No video, no animation:
 * plain HTML plus a few small images, so the booking page loads fast. Shown beside the quiz on a computer.
 */
/* eslint-disable @next/next/no-img-element */

export type AppPhoneStillProps = { business: string; logoUrl: string | null; heroUrl: string | null; primary: string; treatments: { name: string; image: string | null }[] };
type Props = AppPhoneStillProps & { /** CP-317: the funnel uses it flat, without the caption, as a blurred backdrop. */ label?: boolean; tilt?: boolean };

export function AppPhoneStill({ business, logoUrl, heroUrl, primary, treatments, label = true, tilt = true }: Props) {
  const withPhoto = treatments.filter((t) => t.image);
  // Their own photos when we have two; otherwise their treatment names on a soft brand tint (never stock photos).
  const tiles = (withPhoto.length >= 2 ? withPhoto : treatments).slice(0, 4);
  return (
    <figure className="pointer-events-none select-none" aria-hidden>
      {label && <p className="mb-4 text-center text-[13px] font-bold uppercase tracking-[0.12em] text-white/85">Your app is built and waiting</p>}
      <div className="[perspective:1600px]">
        <div className={`mx-auto w-[270px] rounded-[46px] bg-[#0E1220] p-[9px] shadow-[0_50px_90px_-30px_rgba(0,10,40,.8),inset_0_0_0_1.5px_rgba(255,255,255,.12)] ${tilt ? "[transform:rotateY(-16deg)_rotateX(6deg)_rotateZ(1.5deg)]" : ""}`}>
          <div className="relative h-[540px] overflow-hidden rounded-[38px] bg-white text-[#111]">
            <div className="absolute left-1/2 top-2 z-10 h-[22px] w-[86px] -translate-x-1/2 rounded-full bg-[#0E1220]" />
            <div className="flex h-[52px] items-end justify-between px-4 pb-1.5">
              {logoUrl ? <img src={logoUrl} alt="" className="h-6 max-w-[110px] object-contain" /> : <span className="text-[12px] font-bold">{business}</span>}
              <span className="flex gap-1.5"><span className="h-3.5 w-3.5 rounded-full border-2 border-[#1a1a1a]" /><span className="h-3.5 w-3 rounded-[3px] border-2 border-[#1a1a1a]" /></span>
            </div>
            <div className="relative h-[178px] bg-[#1a1a1a]">
              {heroUrl && <img src={heroUrl} alt="" className="h-full w-full object-cover opacity-90" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <p className="absolute inset-x-3 bottom-9 text-[17px] font-semibold leading-tight text-white">Welcome to {business}</p>
              <div className="absolute inset-x-3 -bottom-4 flex items-center justify-between rounded-[12px] bg-white px-3 py-2 shadow-[0_8px_20px_-10px_rgba(0,0,0,.4)]">
                <span className="text-[10.5px] text-[#555]"><b className="text-[12px] text-[#111]">0</b> points</span>
                <span className="rounded-full px-2 py-0.5 text-[9px] font-bold text-white" style={{ background: primary }}>Join</span>
              </div>
            </div>
            <div className="mx-3 mt-7 rounded-[12px] px-3 py-3 text-center text-white" style={{ background: `linear-gradient(115deg, color-mix(in srgb, ${primary} 70%, #000), ${primary} 55%, color-mix(in srgb, ${primary} 70%, #000))` }}>
              <p className="text-[12px] font-semibold leading-snug">Save as a {business} member</p>
              <span className="mt-1.5 inline-block rounded-[7px] bg-white px-2.5 py-1 text-[9.5px] font-semibold text-[#111]">See benefits</span>
            </div>
            {tiles.length > 0 && <p className="mx-3 mt-3 text-[12px] font-semibold">Popular right now</p>}
            <div className="mx-3 mt-1.5 grid grid-cols-2 gap-2">
              {tiles.map((t) => (
                <div key={t.name}>
                  <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-[8px] px-2 text-center" style={{ background: `color-mix(in srgb, ${primary} 14%, #fff)` }}>
                    {t.image ? <img src={t.image} alt="" className="h-full w-full object-cover" /> : <span className="text-[10.5px] font-semibold leading-tight" style={{ color: `color-mix(in srgb, ${primary} 75%, #000)` }}>{t.name}</span>}
                  </div>
                  {t.image && <p className="mt-1 truncate text-[10px] font-medium">{t.name}</p>}
                </div>
              ))}
            </div>
            <div className="absolute inset-x-0 bottom-0 flex h-[46px] items-center justify-around border-t border-[#eee] bg-white/95 px-3">
              {["Home", "Shop", "Scan", "Rewards", "Profile"].map((l, i) => (
                <span key={l} className="flex flex-col items-center gap-0.5 text-[7.5px] font-medium" style={{ color: i === 0 ? "#111" : "#9a9a9a" }}>
                  <span className="h-3.5 w-3.5 rounded-[4px] border-[1.5px] border-current" />{l}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
