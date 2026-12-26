/**
 * CP-326 · How Atlas's head moves, as plain maths (no React, no DOM), so it can be tested.
 *
 * Every state gives a target pose for a moment in time; the component eases toward it with a
 * spring, so switching state mid-move flows into the next one instead of snapping.
 *
 * From the reference sheets: talking = the left · center · right · center tilt with happy eyes;
 * blink = the arc flattens to a line and opens again; thinking = eyes up and to the side with
 * the raised dot; sleepy = eyes closed downward.
 */
export type AtlasState = "idle" | "thinking" | "talking" | "sleepy";

export type Pose = {
  /** Tilt in degrees (negative = his right ear goes up). */
  tilt: number;
  /** Up and down, and a little squash (1 = none). */
  y: number; squash: number;
  /** Eyelids: 1 = happy arc, 0 = a flat line, -1 = closed downward. */
  left: number; right: number;
  /** Where the eyes sit on the visor. */
  lookX: number; lookY: number;
  /** The raised thinking dot (0 hidden, 1 shown) and its float. */
  dot: number; dotY: number;
  /** Ear pads: 0 at rest, 1 lit while he speaks. */
  earL: number; earR: number;
};

export const REST: Pose = { tilt: 0, y: 0, squash: 1, left: 1, right: 1, lookX: 0, lookY: 0, dot: 0, dotY: 0, earL: 0, earR: 0 };
/** The one frame shown for reduced motion, `still`, and before the script runs. */
export const STILL: Record<AtlasState, Pose> = {
  idle: REST,
  talking: REST,
  thinking: { ...REST, tilt: -6, lookX: 7, lookY: -5, left: 0.55, dot: 1 },
  sleepy: { ...REST, tilt: 5, left: -0.8, right: -0.8, lookY: 5 },
};

/** Spring stiffness per value: lids are quick, the head is heavy. Damping is just under critical, for a touch of overshoot. */
const STIFF: Record<keyof Pose, number> = { tilt: 95, y: 150, squash: 170, left: 900, right: 900, lookX: 90, lookY: 90, dot: 160, dotY: 60, earL: 190, earR: 190 };
const KEYS = Object.keys(REST) as (keyof Pose)[];

const { sin, PI, abs, floor } = Math;
/** Repeatable "random" 0..1 for beat n. */
const rnd = (n: number) => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); };
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
/** 0 → 1 → 0 across [from, from + len]. */
const hump = (t: number, from: number, len: number) => (t <= from || t >= from + len ? 0 : sin(((t - from) / len) * PI));

/** Seconds in one blink, and how often they come (one roughly every 3.4 s; every fourth is a double). */
const BLINK = 0.16, EVERY = 3.4;
export function lid(t: number): number {
  const n = floor(t / EVERY), at = 0.7 + rnd(n) * 2, into = t - n * EVERY;
  const shut = (from: number) => into >= from && into < from + BLINK;
  return shut(at) || (n % 4 === 3 && shut(at + 0.3)) ? 0 : 1;
}

const BEAT = 0.46;
const SWAY = [-1, -0.05, 1, 0.05];

export function target(state: AtlasState, t: number): Pose {
  if (state === "talking") {
    const n = floor(t / BEAT), p = (t - n * BEAT) / BEAT;
    const amp = 7 + rnd(n) * 5;
    const side = SWAY[n % 4];
    const pop = sin(p * PI);
    const open = lid(t + 1.1);
    return {
      ...REST,
      tilt: side * amp,
      y: -5 * pop * (0.6 + rnd(n + 9) * 0.6),
      squash: 1 + 0.035 * sin(p * 2 * PI),
      // The eyes bounce with each word, like a smile getting bigger.
      left: open * (0.86 + 0.3 * pop), right: open * (0.86 + 0.3 * pop),
      lookX: side * 4, lookY: -1.5 * pop,
      earL: side > 0.5 ? pop : 0.35 * pop, earR: side < -0.5 ? pop : 0.35 * pop,
    };
  }
  if (state === "thinking") {
    const open = lid(t);
    return {
      ...REST,
      tilt: -6 + 2.4 * sin(t * 1.1), y: 1.5 * sin(t * 1.6),
      left: open * 0.55, right: open,
      lookX: 7 + 2.5 * sin(t * 0.9), lookY: -5 + 1.5 * sin(t * 1.3),
      dot: 1, dotY: -3.5 * abs(sin(t * 2.4)),
      earL: 0.35 + 0.35 * sin(t * 3), earR: 0.35 - 0.35 * sin(t * 3),
    };
  }
  if (state === "sleepy") {
    const breath = sin(t * 0.9);
    return { ...REST, tilt: 5 + 1.6 * breath, y: 2.4 * breath, squash: 1 + 0.012 * breath, left: -0.8, right: -0.8, lookY: 5 };
  }
  // Idle: breathing, a slow sway, a look to one side now and then, a curious tilt, a rare wink.
  const n = floor(t / 6.5), into = t - n * 6.5, dir = rnd(n + 3) > 0.5 ? 1 : -1;
  const curious = smooth((into - 2.2) / 0.5) * (1 - smooth((into - 4.2) / 0.6));
  const open = lid(t);
  const wink = n % 5 === 4 && hump(into, 3, 0.36) > 0 ? 0 : 1;
  return {
    ...REST,
    tilt: 1.6 * sin(t * 0.8) + curious * dir * 8, y: 1.6 * sin(t * 1.5), squash: 1 + 0.008 * sin(t * 1.5),
    left: open, right: open * wink,
    lookX: curious * dir * 6, lookY: curious * -1.5,
  };
}

/** One spring step toward `to`. Mutates and returns pose + velocity; dt is clamped so a background tab can't fling him. */
export function step(pose: Pose, vel: Pose, to: Pose, dt: number): void {
  const total = Math.min(0.1, Math.max(0, dt));
  const parts = Math.max(1, Math.ceil(total / 0.008));
  const h = total / parts;
  for (let i = 0; i < parts; i++) for (const k of KEYS) {
    const s = STIFF[k];
    vel[k] += ((to[k] - pose[k]) * s - vel[k] * 1.7 * Math.sqrt(s)) * h;
    pose[k] += vel[k] * h;
  }
}

/** An eye: a smooth arc of half-width 17.5 that flattens (blink) and turns over (asleep). */
export function eyePath(open: number): string {
  const c = (-14.5 * open * 4) / 3;
  const w = 17.5 + (1 - Math.min(1, abs(open))) * 1.5;
  const f = (v: number) => v.toFixed(2);
  return `M${f(-w)} 0C${f(-w)} ${f(c)} ${f(w)} ${f(c)} ${f(w)} 0`;
}

/** How long he "talks" for a line of text: about reading speed, never dragging on. */
export const talkMs = (text: string) => (text ? Math.min(5200, 900 + text.length * 34) : 0);
