"use client";
/**
 * CP-343 · The Ask tab opens and closes as one piece. Ask something: the photo slides up, the sheet under it
 * becomes the conversation, the question rises out of the box it was typed in and the box settles at the
 * bottom. Back runs it the other way. Only transform and opacity move (and the sheet's corners).
 * With reduced motion, or in a browser that can't animate, the screens simply swap.
 *
 * Atlas, when the clinic has him, travels from the question box to the top of the answers (CP-344).
 *
 * Parts are marked data-ask="…": photo, sheet, say, pill, mate (welcome) · slab, head, buddy, log, box, hint, note (conversation).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export type AskView = "welcome" | "chat" | "team";
type Span = [from: number, to: number];
const OPEN = 680, CLOSE = 560, EASE = "cubic-bezier(.45,.05,.15,1)";
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const canMove = (el: HTMLElement) => typeof el.animate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How long an answer waits so it never lands while the screen is still moving. */
export const ASK_OPEN_MS = OPEN + 120;

export function useAskMotion(view: AskView) {
  const root = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(view);
  const [chat, setChat] = useState<"chat" | "team">(view === "team" ? "team" : "chat");
  const [moving, setMoving] = useState(false);
  // Set while rendering, so the very first frame of the new view already has both screens in place.
  if (seen !== view) {
    setSeen(view);
    if (view !== "welcome") setChat(view);
    if ((seen === "welcome") !== (view === "welcome")) setMoving(true);
  }

  const was = useRef(view), playing = useRef<Animation[]>([]), run = useRef(0);
  /** Where things were on screen just before the tap: the chip or box a question came from, and the chat's box. */
  const start = useRef<{ asked?: DOMRect; box?: DOMRect }>({});
  const tall = useTall();

  useIsoLayoutEffect(() => {
    const before = was.current, el = root.current;
    was.current = view;
    if (!el || before === view) return;
    const part = (n: string) => el.querySelector<HTMLElement>(`[data-ask="${n}"]`);
    const from = start.current;
    start.current = {};
    if (before !== "welcome" && view !== "welcome") { // between the assistant and the team: only the messages change
      if (canMove(el)) part("log")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      return;
    }
    const opening = view !== "welcome", token = ++run.current;
    const finish = () => {
      if (run.current !== token) return;
      run.current++;
      flushSync(() => setMoving(false));
      playing.current.forEach((a) => a.cancel());
      playing.current = [];
      settleFocus(el, opening);
    };
    const wait = () => {
      Promise.all(playing.current.map((a) => a.finished)).then(finish, () => {});
      setTimeout(finish, OPEN + 500); // a page in the background doesn't tick: never leave it half open
    };
    if (!canMove(el)) { queueMicrotask(finish); return; }
    // Changed their mind half way: turn around from here instead of jumping.
    if (playing.current.length) { playing.current.forEach((a) => a.reverse()); wait(); return; }

    const sheet = part("sheet"), pill = part("pill"), box = part("box");
    if (!sheet || !pill) { queueMicrotask(finish); return; }
    const top = sheet.getBoundingClientRect().top, at = pill.getBoundingClientRect(), rest = box?.getBoundingClientRect();
    const up = (y: number) => `translate3d(0, ${y}px, 0)`, total = opening ? OPEN : CLOSE;
    /** `shut` and `open` are how the part looks on either side; it moves during its own slice of the whole. */
    const move = (n: HTMLElement | null | undefined, shut: Keyframe, open: Keyframe, whenOpening: Span = [0, 1], whenClosing: Span = [0, 1]) => {
      if (!n) return;
      const [a, b] = opening ? whenOpening : whenClosing;
      playing.current.push(n.animate(opening ? [shut, open] : [open, shut], { duration: (b - a) * total, delay: a * total, endDelay: (1 - b) * total, easing: EASE, fill: "both" }));
    };
    move(part("photo"), { transform: up(0) }, { transform: up(-top) });
    move(sheet, { transform: up(0) }, { transform: up(-top) });
    el.querySelectorAll<HTMLElement>('[data-ask="say"]').forEach((n) => move(n, { opacity: 1 }, { opacity: 0 }, [0, 0.4], [0.5, 1]));
    move(part("slab"), { transform: up(top), borderTopLeftRadius: "28px", borderTopRightRadius: "28px" }, { transform: up(0), borderTopLeftRadius: "0px", borderTopRightRadius: "0px" });
    move(part("slab"), { opacity: 0 }, { opacity: 1 }, [0.05, 0.5], [0.45, 0.95]);
    move(part("head"), { opacity: 0, transform: up(-14) }, { opacity: 1, transform: up(0) }, [0.52, 1], [0, 0.35]);
    move(part("note"), { opacity: 0 }, { opacity: 1 }, [0.55, 1], [0, 0.3]);
    if (box && rest) {
      move(pill, { opacity: 0 }, { opacity: 0 }); // one box, not two: the conversation's box stands in for it all the way
      const words = pill.querySelector("input")?.getBoundingClientRect(), hint = part("hint"), to = hint?.getBoundingClientRect();
      if (words && to) move(hint, { transform: `translate3d(${words.left - to.left}px, 0, 0)` }, { transform: "translate3d(0, 0, 0)" }); // beside Atlas at first
      move(box, { transform: up(at.top - rest.top) }, { transform: up(!opening && from.box ? from.box.top - rest.top : 0) });
    } else move(pill, { opacity: 1 }, { opacity: 0 }, [0, 0.4], [0.5, 1]);

    const buddy = part("buddy"), mate = part("mate");
    if (buddy && mate) {
      const a = mate.getBoundingClientRect(), b = buddy.getBoundingClientRect(), there = `translate3d(${a.left - b.left}px, ${a.top - b.top}px, 0)`;
      move(buddy, { transform: there }, { transform: "translate3d(0, 0, 0)" });
      if (buddy.dataset.leaves) move(buddy, { opacity: 1 }, { opacity: 0 }, [0, 0.4], [0.5, 1]); // the team's conversation isn't his
    }

    const log = part("log");
    if (!opening) move(log, { opacity: 0, transform: up(28) }, { opacity: 1, transform: up(0) }, [0, 1], [0, 0.45]);
    else if (log) {
      const mine = from.asked ? Array.from(log.querySelectorAll<HTMLElement>("[data-ask-mine]")).pop() : null;
      for (const c of Array.from(log.children) as HTMLElement[]) if (c !== mine) move(c, { opacity: 0, transform: up(36) }, { opacity: 1, transform: up(0) }, [0.5, 1]);
      if (mine && from.asked) {
        const r = mine.getBoundingClientRect(), a = from.asked;
        move(mine, { transform: `translate3d(${a.left - r.left}px, ${a.top + a.height / 2 - r.top - r.height / 2}px, 0)` }, { transform: "translate3d(0, 0, 0)" }, [0, 0.9]);
        move(mine, { opacity: 0 }, { opacity: 1 }, [0, 0.3]);
      }
    }
    wait();
  }, [view]);

  return {
    root, chat, moving,
    /** The full height of the screen, so the box lands in the right place while the keyboard is still closing. */
    tall,
    /** Call right before the view changes. `asked`: what the question was typed in or tapped on. */
    mark(asked?: Element | null) {
      start.current = { asked: asked?.getBoundingClientRect(), box: root.current?.querySelector('[data-ask="box"]')?.getBoundingClientRect() };
      if (document.activeElement instanceof HTMLElement && root.current?.contains(document.activeElement)) document.activeElement.blur(); // puts the keyboard away
    },
  };
}

/** With a mouse and keyboard the cursor goes to the next box; on a phone the keyboard stays down. */
function settleFocus(el: HTMLElement, opened: boolean) {
  const now = document.activeElement;
  if (now && now !== document.body && el.contains(now)) return;
  const typing = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const to = el.querySelector<HTMLElement>(typing ? (opened ? '[data-ask="box"] textarea' : '[data-ask="pill"] input') : opened ? '[data-ask="head"] h1' : '[data-ask="sheet"] h1');
  to?.focus({ preventScroll: true });
}

function useTall() {
  const [tall, setTall] = useState(0);
  useEffect(() => {
    let width = window.innerWidth;
    const fit = () => {
      const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? ""), turned = window.innerWidth !== width;
      width = window.innerWidth;
      setTall((t) => (typing && !turned ? Math.max(t, window.innerHeight) : window.innerHeight));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return tall;
}
