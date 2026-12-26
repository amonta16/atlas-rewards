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

const possessive = (name: string) => `${name}${/s$/i.test(name) ? "’" : "’s"}`;
const REOPEN = "Your phone changes the icon when the app closes. Then open it again from the new icon. If it isn’t on your home screen, look in your list of apps.";
const FAILED = "Your phone couldn’t change the icon. You can try again in Profile.";

export function ClinicIconOffer({ slug, clinicName, iconUrl, joined }: { slug: string; clinicName: string; iconUrl: string | null; joined: boolean }) {
  const onHome = usePathname() === `/${slug}`;
  const [ask, setAsk] = useState<{ offer: IconOffer; status: IconStatus } | null>(null);
  const [after, setAfter] = useState<string | null>(null);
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
    if (!ok) setAfter(FAILED);
    else if (status.applies === "leave") setAfter(REOPEN);
    else close(); // iPhone shows its own message
  }

  return (
    <Portal>
      <div className="fixed inset-0 z-[70] grid animate-fade place-items-center bg-black/45 px-7">
        <div role="dialog" aria-modal aria-labelledby="icon-title" className="w-full max-w-[320px] animate-rise rounded-[24px] bg-white p-6 text-center shadow-2xl">
          {clinic && iconUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={iconUrl} alt="" width={76} height={76} className="mx-auto h-[76px] w-[76px] rounded-[18px] bg-white object-cover shadow-card ring-1 ring-black/5" />
          )}
          <h2 id="icon-title" className={`${clinic && iconUrl ? "mt-4 " : ""}text-[21px] font-semibold leading-tight tracking-[-0.01em]`}>
            {after === FAILED ? "Icon not changed" : after ? "Almost done" : clinic ? `Use ${possessive(clinicName)} icon?` : "Go back to the normal icon?"}
          </h2>
          <p className="mt-2 text-[15px] leading-snug text-sub">
            {after ?? (clinic
              ? status.showsName
                ? `This app will show ${possessive(clinicName)} icon and name on your home screen.`
                : `This app will show ${possessive(clinicName)} icon on your home screen. The name under it stays MedSpa App.`
              : `Your home screen shows another clinic’s icon, and ${clinicName} doesn’t have one yet.`)}
          </p>
          {after === REOPEN ? (
            <>
              <button ref={yes} type="button" className="btn-ink mt-5" onClick={() => { close(); void leaveApp(); }}>Close the app</button>
              <button type="button" className="mt-1.5 h-11 w-full text-[15.5px] text-sub" onClick={close}>Later</button>
            </>
          ) : after ? (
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

export function ClinicIconRow({ slug, clinicName, joined }: { slug: string; clinicName: string; joined: boolean }) {
  const [status, setStatus] = useState<IconStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);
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
    setNote(!ok ? "Your phone couldn’t change the icon. Try again." : status?.applies === "leave" ? REOPEN : null);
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
      {note && (
        <div className="-mt-1 px-4 pb-3 pl-[3.1rem]">
          <p role="status" className="text-[13px] leading-snug text-sub">{note}</p>
          {note === REOPEN && <button type="button" onClick={() => void leaveApp()} className="mt-2 h-9 rounded-full bg-page px-4 text-[14px] font-semibold">Close the app</button>}
        </div>
      )}
    </li>
  );
}
