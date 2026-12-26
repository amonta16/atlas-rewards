"use client";
/**
 * CP-327 · "Use Dermscapes' icon?" once per clinic on Home, after the patient has joined, and a row in
 * Profile to change their mind. Only inside the MedSpa App 1.2+ (lib/clinic-icon.ts).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ICON_CHANGED, iconStatus, leaveApp, markAsked, setIcon } from "@/lib/clinic-icon";
import { iconOffer, iconRow, type IconOffer, type IconStatus } from "@/lib/clinic-icon-rules";
import { IcSpark } from "./icons";
import { Portal } from "./portal";
import { ReopenDemo } from "./reopen-demo";

const possessive = (name: string) => `${name}${/s$/i.test(name) ? "’" : "’s"}`;
/** The normal MedSpa App icon, for the "before" in the animation and for going back to it. */
const NORMAL_ICON = "/medspa-app-icon.png";
const FAILED = "Your phone couldn’t change the icon. You can try again in Profile.";

/**
 * CP-331 · After a change: the whole screen shows how to close and reopen (components/reopen-demo.tsx).
 * Android changes the icon when the app closes, so the button does that. An iPhone app can't close itself.
 */
function ReopenScreen({ to, clinicName, iconUrl, color, leaves, onClose }: { to: "clinic" | "normal"; clinicName: string; iconUrl: string | null; color: string; leaves: boolean; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  const clinicIcon = iconUrl ?? NORMAL_ICON;
  return (
    <Portal>
      <div role="dialog" aria-modal aria-labelledby="icon-title" className="fixed inset-0 z-[70] flex animate-fade flex-col items-center overflow-y-auto bg-[#F7F8F8] px-6 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(36px,calc(env(safe-area-inset-top)+20px))] text-ink">
        <div className="my-auto w-full max-w-[360px]">
          <ReopenDemo color={color} name={to === "clinic" ? clinicName : "MedSpa App"} iconUrl={to === "clinic" ? clinicIcon : NORMAL_ICON} oldIconUrl={to === "clinic" ? NORMAL_ICON : clinicIcon} />
        </div>
        <div className="mt-6 w-full max-w-[360px] text-center">
          <button ref={first} type="button" className="btn-ink" onClick={() => { onClose(); if (leaves) void leaveApp(); }}>{leaves ? "Close the app" : "Got it"}</button>
          {leaves
            ? <button type="button" className="mt-1 h-11 w-full text-[15.5px] text-sub" onClick={onClose}>Later</button>
            : null}
          {leaves && <p className="text-[12.5px] leading-snug text-sub">Not on your home screen? Look in your list of apps.</p>}
        </div>
      </div>
    </Portal>
  );
}

export function ClinicIconOffer({ slug, clinicName, iconUrl, color, joined }: { slug: string; clinicName: string; iconUrl: string | null; color: string; joined: boolean }) {
  const onHome = usePathname() === `/${slug}`;
  const [ask, setAsk] = useState<{ offer: IconOffer; status: IconStatus } | null>(null);
  const [after, setAfter] = useState<"reopen" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!onHome || !joined || ask) return;
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      // One question at a time: wait for the notifications screen, a gift or any sheet to close.
      if (document.querySelector('[role="dialog"]')) { timer = setTimeout(look, 1000); return; }
      const status = await iconStatus();
      const offer = iconOffer(status, slug, joined);
      if (stop || !status || !offer) return;
      if (document.querySelector('[role="dialog"]')) { timer = setTimeout(look, 1000); return; }
      setAsk({ offer, status });
      void markAsked(offer.key); // shown counts as asked, whatever they tap
    };
    timer = setTimeout(look, 1500);
    return () => { stop = true; clearTimeout(timer); };
  }, [onHome, joined, slug, ask]);

  useEffect(() => { if (ask) yes.current?.focus(); }, [ask, after]);

  if (!ask) return null;
  const { offer, status } = ask;
  const clinic = offer.kind === "clinic";
  const close = () => { setAsk(null); setAfter(null); };

  async function accept() {
    setBusy(true);
    const ok = await setIcon(clinic ? slug : null);
    setBusy(false);
    setAfter(ok ? "reopen" : "failed"); // on an iPhone, Apple's own message sits on top first
  }
  if (after === "reopen") return <ReopenScreen to={offer.kind} clinicName={clinicName} iconUrl={iconUrl} color={color} leaves={status.applies === "leave"} onClose={close} />;

  return (
    <Portal>
      <div className="fixed inset-0 z-[70] grid animate-fade place-items-center bg-black/45 px-7">
        <div role="dialog" aria-modal aria-labelledby="icon-title" className="w-full max-w-[320px] animate-rise rounded-[24px] bg-white p-6 text-center shadow-2xl">
          {clinic && iconUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={iconUrl} alt="" width={76} height={76} className="mx-auto h-[76px] w-[76px] rounded-[18px] bg-white object-cover shadow-card ring-1 ring-black/5" />
          )}
          <h2 id="icon-title" className={`${clinic && iconUrl ? "mt-4 " : ""}text-[21px] font-semibold leading-tight tracking-[-0.01em]`}>
            {after ? "Icon not changed" : clinic ? `Use ${possessive(clinicName)} icon?` : "Go back to the normal icon?"}
          </h2>
          <p className="mt-2 text-[15px] leading-snug text-sub">
            {after ? FAILED : (clinic
              ? status.showsName
                ? `This app will show ${possessive(clinicName)} icon and name on your home screen.`
                : `This app will show ${possessive(clinicName)} icon on your home screen. The name under it stays MedSpa App.`
              : `Your home screen shows another clinic’s icon, and ${clinicName} doesn’t have one yet.`)}
          </p>
          {after ? (
            <button ref={yes} type="button" className="btn-ink mt-5" onClick={close}>OK</button>
          ) : (
            <>
              <button ref={yes} type="button" className="btn-ink mt-5" disabled={busy} onClick={accept}>{clinic ? "Use this icon" : "Use the normal icon"}</button>
              <button type="button" className="mt-1.5 h-11 w-full text-[15.5px] text-sub" disabled={busy} onClick={close}>{clinic ? "Not now" : "Keep it"}</button>
              {clinic && <p className="mt-1 text-[12.5px] text-sub">You can change this in Profile.</p>}
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}

export function ClinicIconRow({ slug, clinicName, iconUrl, color, joined }: { slug: string; clinicName: string; iconUrl: string | null; color: string; joined: boolean }) {
  const [status, setStatus] = useState<IconStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reopen, setReopen] = useState<"clinic" | "normal" | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(() => { void iconStatus().then(setStatus); }, []);
  useEffect(() => {
    read();
    window.addEventListener(ICON_CHANGED, read);
    return () => window.removeEventListener(ICON_CHANGED, read);
  }, [read]);

  const row = iconRow(status, slug, joined);
  if (!status || !row) return null;
  const on = status.current === slug;
  async function change(to: string | null) {
    setBusy(true);
    const ok = await setIcon(to);
    setNote(ok ? null : "Your phone couldn’t change the icon. Try again.");
    if (ok) setReopen(to ? "clinic" : "normal");
    setBusy(false);
  }
  return (
    <li>
      <div className="flex items-center gap-3.5 px-4 py-3.5">
        <IcSpark className="h-5 w-5 text-sub" />
        <span className="flex-1">
          <span className="block text-[15.5px] font-medium">{row === "switch" ? `${possessive(clinicName)} app icon` : "App icon"}</span>
          <span className="block text-[13px] text-sub">{on ? "On your home screen" : status.current ? "Showing another clinic’s icon" : "Showing the normal icon"}</span>
        </span>
        {row === "switch" ? (
          <button type="button" role="switch" aria-checked={on} aria-label={`Use ${possessive(clinicName)} app icon`} disabled={busy} onClick={() => change(on ? null : slug)}
            className={`relative h-7 w-12 rounded-full transition ${on ? "bg-ink" : "bg-line"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.4rem]" : "left-0.5"}`} />
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => change(null)} className="h-9 rounded-full bg-page px-4 text-[14px] font-semibold">Use normal</button>
        )}
      </div>
      {note && <p role="status" className="-mt-1 px-4 pb-3 pl-[3.1rem] text-[13px] leading-snug text-sub">{note}</p>}
      {reopen && <ReopenScreen to={reopen} clinicName={clinicName} iconUrl={iconUrl} color={color} leaves={status.applies === "leave"} onClose={() => setReopen(null)} />}
    </li>
  );
}
