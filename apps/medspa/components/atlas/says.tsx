"use client";
/** CP-326 · Atlas saying something: his head and a bubble. He talks while a new line comes in, then goes back to idle. */
import { useEffect, useState } from "react";
import { talkMs, type AtlasState } from "@/lib/atlas-motion";
import { AtlasHead } from "./head";

/** thinking while busy → talking when a new line arrives → `rest`. */
export function useAtlasState(line: string, busy: boolean, rest: AtlasState = "idle"): AtlasState {
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    if (busy || !line) { setTalking(false); return; }
    setTalking(true);
    const t = setTimeout(() => setTalking(false), talkMs(line));
    return () => clearTimeout(t);
  }, [line, busy]);
  return busy ? "thinking" : talking ? "talking" : rest;
}

export function AtlasSays({ text, busy = false, rest = "idle", size = 84, children, className = "" }: {
  text: string; busy?: boolean; rest?: AtlasState; size?: number; children?: React.ReactNode; className?: string;
}) {
  const state = useAtlasState(text, busy, rest);
  const words = text.split(" ");
  const each = words.length ? Math.min(70, (talkMs(text) * 0.7) / words.length) : 0;
  return (
    <div className={`flex items-center gap-4 sm:gap-5 ${className}`}>
      <AtlasHead size={size} state={state} className="mx-1" />
      <div className="relative min-w-0 flex-1 rounded-[20px] bg-white px-4 py-3.5 shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)] sm:px-5">
        <span aria-hidden className="absolute -left-[6px] top-1/2 h-4 w-4 -translate-y-1/2 rotate-45 rounded-[3px] bg-white" />
        <p aria-live="polite" aria-busy={busy} className="relative text-[15px] leading-snug">
          {busy
            ? <span className="text-sub">Having a look…</span>
            : words.map((w, i) => <span key={`${text}-${i}`} className="atlas-word" style={{ animationDelay: `${Math.round(i * each)}ms` }}>{w}{i < words.length - 1 ? " " : ""}</span>)}
        </p>
        {!busy && children && <div className="relative mt-3">{children}</div>}
      </div>
    </div>
  );
}
