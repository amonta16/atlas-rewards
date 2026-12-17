"use client";
/**
 * Push opt-in. Right after sign-in: one full screen, once per sign-in.
 * Profile: a Notifications row with an on/off switch. No card on Home: a phone
 * that already allowed notifications gets each clinic it opens connected quietly. On iPhone in Safari it shows
 * how to add the app to the Home Screen first (Apple's rule for web push).
 */
import { useEffect, useState } from "react";
import { pushState, relinkPush, takeSignedIn, turnOffPush, turnOnPush, type PushState } from "@/lib/push-client";
import { IcBell, IcSpark } from "./icons";
import { Portal } from "./portal";

const CHANGED = "ms-push-changed";

function usePush(demo: boolean, clinicId: string) {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    const read = () => { pushState(demo, clinicId).then(setState).catch(() => setState("unsupported")); };
    read();
    window.addEventListener(CHANGED, read);
    return () => window.removeEventListener(CHANGED, read);
  }, [demo, clinicId]);
  return [state, setState] as const;
}

const SHARE_HINT = "Tap the Share button, then “Add to Home Screen”. Open the app from your Home Screen to turn on notifications.";

/**
 * Shown on the first clinic screen after sign-in, not inside sign-in: that
 * screen's load enrolls a new patient, and saving a push token needs the membership.
 */
export function NotifyAfterSignIn({ clinicId, clinicName, slug, demo, signedIn }: { clinicId: string; clinicName: string; slug: string; demo: boolean; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    const justSignedIn = takeSignedIn(slug);
    (async () => {
      // Already allowed on this phone (another location): connect this one, ask nothing.
      if (!demo && (await relinkPush(clinicId))) { window.dispatchEvent(new Event(CHANGED)); return; }
      if (justSignedIn && (await pushState(demo, clinicId)) === "off") setOpen(true);
    })().catch(() => {});
  }, [signedIn, slug, demo, clinicId]);

  async function turnOn() {
    setBusy(true);
    await turnOnPush(clinicId, { demo, clinicName }).catch(() => "off" as const);
    window.dispatchEvent(new Event(CHANGED));
    setOpen(false);
  }

  if (!open) return null;
  return (
    <Portal>
      <div role="dialog" aria-modal aria-labelledby="notify-title" className="fixed inset-0 z-[70] mx-auto flex max-w-md animate-fade flex-col bg-page px-6 text-center"
        style={{ paddingTop: "calc(2rem + env(safe-area-inset-top, 0px))", paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))" }}>
        <div className="flex flex-1 animate-rise flex-col items-center justify-center">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-white text-ink shadow-card"><IcBell className="h-9 w-9" /></span>
          <h1 id="notify-title" className="mt-7 text-[30px] font-semibold leading-[1.15] tracking-[-0.02em]">Never miss a reward</h1>
          <p className="mt-3 max-w-[300px] text-[16px] leading-snug text-sub">Get your rewards and visit updates from {clinicName}.</p>
        </div>
        <button type="button" className="btn-ink" disabled={busy} onClick={turnOn}>{busy ? "Turning on…" : "Turn on notifications"}</button>
        <button type="button" className="mt-2 h-12 text-[16px] text-sub" disabled={busy} onClick={() => setOpen(false)}>Not now</button>
      </div>
    </Portal>
  );
}

export function NotifyRow({ clinicId, clinicName, demo }: { clinicId: string; clinicName: string; demo: boolean }) {
  const [state, setState] = usePush(demo, clinicId);
  const [busy, setBusy] = useState(false);
  if (!state || state === "unsupported") return null;
  const on = state === "on";
  const sub = state === "needs-install" ? "Add the app to your Home Screen first" : state === "blocked" ? "Blocked in your phone's settings" : on ? "On for this device" : "Off";
  return (
    <li>
      <div className="flex items-center gap-3.5 px-4 py-3.5">
        <IcSpark className="h-5 w-5 text-sub" />
        <span className="flex-1">
          <span className="block text-[15.5px] font-medium">Notifications</span>
          <span className="block text-[13px] text-sub">{sub}</span>
        </span>
        {(state === "on" || state === "off") && (
          <button type="button" role="switch" aria-checked={on} aria-label="Notifications" disabled={busy}
            onClick={async () => { setBusy(true); setState(await (on ? turnOffPush() : turnOnPush(clinicId, { demo, clinicName })).catch(() => state)); setBusy(false); }}
            className={`relative h-7 w-12 rounded-full transition ${on ? "bg-ink" : "bg-line"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.4rem]" : "left-0.5"}`} />
          </button>
        )}
      </div>
      {state === "needs-install" && <p className="-mt-1 px-4 pb-3 pl-[3.1rem] text-[13px] text-sub">{SHARE_HINT}</p>}
    </li>
  );
}
