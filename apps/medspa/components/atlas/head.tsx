"use client";
/**
 * CP-326 · Atlas, the med spa owner's assistant: his head, drawn in SVG (2D only).
 *
 *   <AtlasHead size={72} state="talking" />
 *
 * States: idle (blinks, small tilts) · thinking (looks up, the dot floats) · talking (sways and
 * bounces, ear pads light up) · sleepy (nothing to do). lib/atlas-motion.ts has the movement; this
 * draws it and springs between poses. `still`, or "reduce motion" on the device, shows one frame.
 * It stops running when off screen or in a background tab. Patients see him on the Ask tab, as the
 * face of the AI assistant (CP-344), where a clinic can turn him off.
 */
import { useEffect, useId, useRef } from "react";
import { eyePath, REST, step, STILL, target, type AtlasState, type Pose } from "@/lib/atlas-motion";

const NAVY = "#000F30", WHITE = "#F9FAFB", CYAN = "#00B2EE", BLUE = "#0A97FF";

type Parts = Record<"head" | "face" | "eyeL" | "eyeR" | "eyes" | "dot" | "earL" | "earR" | "tickL" | "tickR", SVGElement | null>;

const n = (v: number) => v.toFixed(2);
const headT = (p: Pose) => `translate(0 ${n(p.y)}) rotate(${n(p.tilt)}) scale(${n(1 / p.squash)} ${n(p.squash)})`;
const faceT = (p: Pose) => `translate(${n(p.lookX * 0.35)} ${n(p.lookY * 0.35)})`;
const eyesT = (p: Pose) => `translate(${n(p.lookX)} ${n(p.lookY)})`;
const dotT = (p: Pose) => `translate(44 ${n(-23 + p.dotY)}) scale(${n(Math.max(0, p.dot))})`;
const earT = (v: number, side: 1 | -1) => `translate(${n(side * (98.5 + v * 2.5))} 9) scale(${n(1 + v * 0.07)})`;
const tick = (v: number) => n(Math.max(0, Math.min(1, v * 1.5 - 0.5)));

function draw(el: Parts, p: Pose) {
  el.head?.setAttribute("transform", headT(p));
  el.face?.setAttribute("transform", faceT(p));
  el.eyes?.setAttribute("transform", eyesT(p));
  el.eyeL?.setAttribute("d", eyePath(p.left));
  el.eyeR?.setAttribute("d", eyePath(p.right));
  el.dot?.setAttribute("transform", dotT(p));
  el.earL?.setAttribute("transform", earT(p.earL, -1));
  el.earR?.setAttribute("transform", earT(p.earR, 1));
  el.tickL?.setAttribute("opacity", tick(p.earL));
  el.tickR?.setAttribute("opacity", tick(p.earR));
}

export function AtlasHead({ size = 64, state = "idle", still = false, className = "", title }: {
  size?: number; state?: AtlasState; still?: boolean; className?: string;
  /** Set when he stands alone; otherwise he's decoration next to his words. */
  title?: string;
}) {
  const clip = useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const el = useRef<Parts>({ head: null, face: null, eyeL: null, eyeR: null, eyes: null, dot: null, earL: null, earR: null, tickL: null, tickR: null });
  const pose = useRef<Pose>({ ...STILL[state] });
  const vel = useRef<Pose>(Object.fromEntries(Object.keys(REST).map((k) => [k, 0])) as Pose);
  const now = useRef<{ state: AtlasState; since: number }>({ state, since: 0 });
  const redraw = useRef<() => void>(() => {});

  useEffect(() => { now.current = { state, since: performance.now() }; redraw.current(); }, [state]);

  useEffect(() => {
    const node = svg.current;
    if (!node) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0, last = 0, seen = true;
    const frame = (ms: number) => {
      const { state: s, since } = now.current;
      step(pose.current, vel.current, target(s, Math.max(0, ms - since) / 1000), last ? (ms - last) / 1000 : 0);
      last = ms;
      draw(el.current, pose.current);
      raf = requestAnimationFrame(frame);
    };
    const sync = () => {
      cancelAnimationFrame(raf); raf = 0; last = 0;
      if (still || calm.matches) {
        Object.assign(pose.current, STILL[now.current.state]);
        for (const k of Object.keys(vel.current) as (keyof Pose)[]) vel.current[k] = 0;
        draw(el.current, pose.current);
      } else if (seen) raf = requestAnimationFrame(frame);
    };
    redraw.current = () => { if (still || calm.matches) sync(); };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting !== seen) { seen = e.isIntersecting; sync(); } });
    io.observe(node);
    calm.addEventListener("change", sync);
    sync();
    return () => { cancelAnimationFrame(raf); io.disconnect(); calm.removeEventListener("change", sync); redraw.current = () => {}; };
  }, [still]);

  // Small sizes get heavier lines, so he still reads as Atlas at 24 px.
  const small = size < 40;
  const line = small ? 14 : 11, eye = small ? 15 : 11;
  const p = STILL[state];
  const set = (k: keyof Parts) => (e: SVGElement | null) => { el.current[k] = e; };
  const ear = (side: 1 | -1) => (
    <g ref={set(side < 0 ? "earL" : "earR")} transform={earT(0, side)}>
      <ellipse rx="22.5" ry="38.5" fill={WHITE} stroke={NAVY} strokeWidth={line} />
      <ellipse cx={side * 9.5} rx="14" ry="31" fill={BLUE} clipPath={`url(#${clip})`} />
    </g>
  );
  const ticks = (side: 1 | -1) => (
    <g ref={set(side < 0 ? "tickL" : "tickR")} opacity="0" stroke={BLUE} strokeWidth="7" strokeLinecap="round" transform={`scale(${side} 1)`}>
      <path d="M118-60 128-74M133-42 149-50M106-78 111-93" />
    </g>
  );
  // React draws the first frame (`state` at mount); after that only draw() touches the moving parts.
  const first = useRef(p).current;
  return (
    <svg ref={svg} viewBox="-134 -112 268 224" width={size} height={Math.round((size * 224) / 268)} overflow="visible"
      className={`shrink-0 select-none ${className}`} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs><clipPath id={clip}><ellipse rx="17" ry="33" /></clipPath></defs>
      <g ref={set("head")} transform={headT(first)}>
        {!small && ticks(-1)}{!small && ticks(1)}
        <ellipse rx="99.5" ry="98.5" fill={WHITE} stroke={NAVY} strokeWidth={line} />
        <g ref={set("face")} transform={faceT(first)}><ellipse cy="7" rx="84" ry="65" fill={NAVY} /></g>
        {ear(-1)}{ear(1)}
        <g ref={set("eyes")} transform={eyesT(first)}>
          <g fill="none" stroke={CYAN} strokeWidth={eye} strokeLinecap="round">
            <g transform="translate(-33.5 5.5)"><path ref={set("eyeL")} d={eyePath(first.left)} /></g>
            <g transform="translate(33.5 5.5)"><path ref={set("eyeR")} d={eyePath(first.right)} /></g>
          </g>
          <g ref={set("dot")} transform={dotT(first)}><circle r="8" fill={CYAN} /></g>
        </g>
      </g>
    </svg>
  );
}
