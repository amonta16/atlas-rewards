"use client";
/**
 * CP-331 · "Close the app and reopen it", shown instead of explained: a phone swipes the app away, the
 * clinic's icon takes its place on the home screen, a finger taps it and the app opens again. Loops.
 *
 * Drawn here rather than a video: it shows this clinic's own icon and brand color. The other apps are
 * plain tiles on purpose (no other company's icons). Only transform, opacity and clip-path move, through
 * the browser's own animation engine, all on one clock. With "reduce motion" it shows the last step, still.
 */
import { useEffect, useRef } from "react";

const W = 240, H = 500, ICON = 42;
/** Where the clinic's icon sits: second in the fourth row. */
const COL = (c: number) => 20 + c * 52.7, ROW = (r: number) => 52 + r * 66;
const IX = COL(1), IY = ROW(3);
const S = ICON / W;
const AT_ICON = `translate(${IX + ICON / 2 - W / 2}px, ${IY + ICON / 2 - H / 2}px) scale(${S})`;
const SQUARE = `inset(${(H - W) / 2}px 0px round 54px)`, FULL = "inset(0px 0px round 30px)";
const CARD = "translate(0px, -4px) scale(0.64)", GONE = "translate(0px, -470px) scale(0.64)";

const OUT = "cubic-bezier(.22,.9,.24,1)", BOTH = "cubic-bezier(.6,.02,.2,1)", UP = "cubic-bezier(.5,0,.75,.4)";
export const LOOP = 7400;
type Step = [ms: number, frame: Keyframe, easing?: string];

/** One clock for every part, in ms. The easing on a step is the way to the next one. */
export const TIMELINE: Record<string, Step[]> = {
  app: [
    [0, { transform: "none", clipPath: FULL, opacity: 1 }], [800, { transform: "none", clipPath: FULL, opacity: 1 }, OUT],
    [1550, { transform: CARD, clipPath: "inset(0px 0px round 38px)", opacity: 1 }], [2150, { transform: CARD, clipPath: "inset(0px 0px round 38px)", opacity: 1 }, UP],
    [2560, { transform: GONE, clipPath: "inset(0px 0px round 38px)", opacity: 1 }], [2561, { transform: GONE, clipPath: SQUARE, opacity: 0 }],
    [2700, { transform: AT_ICON, clipPath: SQUARE, opacity: 0 }], [4780, { transform: AT_ICON, clipPath: SQUARE, opacity: 0 }],
    [4800, { transform: AT_ICON, clipPath: SQUARE, opacity: 1 }, OUT], [5500, { transform: "none", clipPath: FULL, opacity: 1 }], [LOOP, { transform: "none", clipPath: FULL, opacity: 1 }],
  ],
  other: [
    [0, { transform: "translate(-210px, 0px) scale(.6)", opacity: 0 }], [800, { transform: "translate(-210px, 0px) scale(.6)", opacity: 0 }, OUT],
    [1550, { transform: "translate(-128px, 0px) scale(.6)", opacity: 1 }], [2300, { transform: "translate(-128px, 0px) scale(.6)", opacity: 1 }, BOTH],
    [2900, { transform: "translate(-128px, 0px) scale(.5)", opacity: 0 }], [LOOP, { transform: "translate(-210px, 0px) scale(.6)", opacity: 0 }],
  ],
  home: [
    [0, { transform: "scale(.9)", opacity: 0.25 }], [2450, { transform: "scale(.9)", opacity: 0.25 }, OUT], [3150, { transform: "scale(1)", opacity: 1 }],
    [4780, { transform: "scale(1)", opacity: 1 }, OUT], [5500, { transform: "scale(1.12)", opacity: 0.25 }], [LOOP, { transform: "scale(.9)", opacity: 0.25 }],
  ],
  icon: [
    [0, { transform: "scale(1)" }], [3400, { transform: "scale(1)" }, OUT], [3620, { transform: "scale(1.2)" }, OUT], [4000, { transform: "scale(1)" }],
    [4560, { transform: "scale(1)" }, OUT], [4680, { transform: "scale(.88)" }, OUT], [4800, { transform: "scale(1)" }], [LOOP, { transform: "scale(1)" }],
  ],
  fresh: [[0, { opacity: 0 }], [3400, { opacity: 0 }], [3600, { opacity: 1 }], [LOOP, { opacity: 1 }]],
  finger: [
    [0, { transform: "translate(120px, 486px) scale(1.5)", opacity: 0 }], [560, { transform: "translate(120px, 486px) scale(1.5)", opacity: 0 }],
    [760, { transform: "translate(120px, 486px) scale(1)", opacity: 1 }, OUT], [1450, { transform: "translate(120px, 318px) scale(1)", opacity: 1 }], [1640, { transform: "translate(120px, 318px) scale(1.5)", opacity: 0 }],
    [1641, { transform: "translate(120px, 330px) scale(1.5)", opacity: 0 }], [1900, { transform: "translate(120px, 330px) scale(1.5)", opacity: 0 }],
    [2100, { transform: "translate(120px, 330px) scale(1)", opacity: 1 }, UP], [2500, { transform: "translate(120px, 110px) scale(1)", opacity: 1 }], [2640, { transform: "translate(120px, 80px) scale(1.4)", opacity: 0 }],
    [2641, { transform: `translate(${IX + 26}px, ${IY + 62}px) scale(1.5)`, opacity: 0 }], [4120, { transform: `translate(${IX + 26}px, ${IY + 62}px) scale(1.5)`, opacity: 0 }, OUT],
    [4500, { transform: `translate(${IX + 22}px, ${IY + 24}px) scale(1.15)`, opacity: 1 }], [4660, { transform: `translate(${IX + 22}px, ${IY + 24}px) scale(.9)`, opacity: 1 }], [4960, { transform: `translate(${IX + 22}px, ${IY + 24}px) scale(1.5)`, opacity: 0 }],
    [LOOP, { transform: "translate(120px, 486px) scale(1.5)", opacity: 0 }],
  ],
  close: [[0, { opacity: 1 }], [2700, { opacity: 1 }], [3050, { opacity: 0.3 }], [LOOP - 350, { opacity: 0.3 }], [LOOP, { opacity: 1 }]],
  reopen: [[0, { opacity: 0.3 }], [2700, { opacity: 0.3 }], [3050, { opacity: 1 }], [LOOP - 350, { opacity: 1 }], [LOOP, { opacity: 0.3 }]],
};
/** The still picture: the clinic's icon on the home screen, about to be tapped. */
export const STILL_AT = 4560;

const TILES = ["#8EC5FF", "#FFC48A", "#B9A7F5", "#8FD9B6", "#F7A8B8", "#FFDE8A", "#9BD8E8", "#C9CEDA", "#A9C3F2", "#F2B6A0", "#B7DFA4", "#D9B8EC", "#9AAEC8"];
const layer: React.CSSProperties = { position: "absolute", inset: 0, willChange: "transform, opacity" };

export function ReopenDemo({ iconUrl, oldIconUrl, name, color }: { iconUrl: string; oldIconUrl: string; name: string; color: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const runs = Object.entries(TIMELINE).flatMap(([part, steps]) => {
      const node = el.querySelector(`[data-part="${part}"]`);
      return node ? [node.animate(steps.map(([ms, f, easing]) => ({ ...f, offset: ms / LOOP, easing: easing ?? "linear" })), { duration: LOOP, iterations: Infinity })] : [];
    });
    // Same start for every part, so they can never drift apart.
    const t0 = document.timeline.currentTime;
    const sync = () => runs.forEach((a) => { if (calm.matches) { a.pause(); a.currentTime = STILL_AT; } else { a.play(); a.startTime = t0; } });
    sync();
    calm.addEventListener("change", sync);
    return () => { calm.removeEventListener("change", sync); runs.forEach((a) => a.cancel()); };
  }, []);

  const img = (src: string, size: number, radius: number, extra?: React.CSSProperties) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} draggable={false} style={{ width: size, height: size, borderRadius: radius, objectFit: "cover", background: "#fff", display: "block", ...extra }} />
  );
  return (
    <div ref={root} style={{ textAlign: "center" }}>
      <h2 id="icon-title" style={{ fontSize: 27, lineHeight: 1.22, fontWeight: 600, letterSpacing: "-0.015em", margin: 0 }}>
        <span data-part="close" style={{ display: "block" }}>Close the app</span>{" "}
        <span data-part="reopen" style={{ display: "block" }}>and reopen it</span>
      </h2>
      <div aria-hidden style={{ position: "relative", width: W + 14, height: H + 14, margin: "26px auto 0", borderRadius: 41, background: "#11141d", padding: 7, boxSizing: "border-box", boxShadow: "0 26px 50px -26px rgba(17,20,29,.5)" }}>
        <div style={{ position: "relative", width: W, height: H, borderRadius: 34, overflow: "hidden", isolation: "isolate", background: `linear-gradient(160deg, color-mix(in srgb, ${color} 34%, #fff) 0%, color-mix(in srgb, ${color} 62%, #fff) 45%, color-mix(in srgb, ${color} 72%, #101626) 100%)` }}>
          <div data-part="home" style={layer}>
            {TILES.map((c, i) => <span key={c} style={{ position: "absolute", left: COL(i % 4), top: ROW(Math.floor(i / 4)), width: ICON, height: ICON, borderRadius: 10, background: `linear-gradient(180deg, #ffffff66, transparent), ${c}` }} />)}
            <span style={{ position: "absolute", left: 10, right: 10, bottom: 10, height: 62, borderRadius: 24, background: "rgba(255,255,255,.28)" }} />
            {["#7FD79B", "#8EC5FF", "#C9CEDA", "#F7A8B8"].map((c, i) => <span key={c} style={{ position: "absolute", left: COL(i), bottom: 20, width: ICON, height: ICON, borderRadius: 10, background: `linear-gradient(180deg, #ffffff66, transparent), ${c}` }} />)}
            <span data-part="icon" style={{ position: "absolute", left: IX, top: IY, width: ICON, height: ICON }}>
              {img(oldIconUrl, ICON, 10, { position: "absolute", inset: 0 })}
              <span data-part="fresh" style={{ position: "absolute", inset: 0 }}>{img(iconUrl, ICON, 10)}</span>
            </span>
          </div>
          <div data-part="other" style={{ ...layer, borderRadius: 38, background: "linear-gradient(180deg,#F4F6FA,#DDE3EE)", boxShadow: "0 12px 40px rgba(16,22,38,.22)" }}>
            {[70, 128, 186].map((y) => <span key={y} style={{ position: "absolute", left: 24, right: 24, top: y, height: 42, borderRadius: 14, background: "#fff" }} />)}
          </div>
          <div data-part="app" style={{ ...layer, background: "#fff", display: "grid", placeItems: "center" }}>
            <div style={{ display: "grid", justifyItems: "center", gap: 14 }}>
              {img(iconUrl, 92, 21, { boxShadow: "0 0 0 1px rgba(23,27,38,.06), 0 14px 30px -18px rgba(23,27,38,.5)" })}
              <span style={{ fontSize: 17, fontWeight: 600, color: "#171B26", maxWidth: 190, lineHeight: 1.2 }}>{name}</span>
            </div>
          </div>
          <span style={{ position: "absolute", left: "50%", top: 9, width: 66, height: 19, marginLeft: -33, borderRadius: 12, background: "#11141d" }} />
          <span style={{ position: "absolute", left: "50%", bottom: 6, width: 82, height: 4, marginLeft: -41, borderRadius: 4, background: "rgba(23,27,38,.45)" }} />
          <span data-part="finger" style={{ position: "absolute", left: -17, top: -17, width: 34, height: 34, borderRadius: 34, background: "rgba(23,27,38,.3)", boxShadow: "0 0 0 2px rgba(255,255,255,.75)", willChange: "transform, opacity" }} />
        </div>
      </div>
    </div>
  );
}
