"use client";
/**
 * Getting the app onto a phone, until it's in the app stores.
 *   iPhone  · Apple offers no install button to websites, so show the Share steps.
 *   Android · Chrome's own Install prompt when it offers one, otherwise the menu steps.
 *   Computer· a QR code to open this clinic's app on the phone.
 * Home shows a dismissible card on phones. Profile always has the row.
 * Neither shows once the app is running from the Home Screen, or inside the
 * MedSpa App (it's already installed).
 *
 * Showcase clinics (Med Spa SLO, for filming demos) send phones to the MedSpa App in the
 * App Store / Google Play instead: the sheet opens by itself once per visit, and says to
 * search the clinic's name inside the app.
 */
import { useCallback, useEffect, useState } from "react";
import QRCode from "react-qr-code";
import { IcClose, IcNext, IcPhone } from "./icons";
import { Portal } from "./portal";
import { isNativeApp } from "@/lib/native";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/store-links";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Device = "ios" | "android" | "computer";

function useInstall() {
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [device, setDevice] = useState<Device>("computer");
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    const ua = nav.userAgent;
    const ipadAsMac = /Macintosh/.test(ua) && nav.maxTouchPoints > 1;
    setDevice(/iPhone|iPad|iPod/.test(ua) || ipadAsMac ? "ios" : /Android/.test(ua) ? "android" : "computer");
    setInstalled(isNativeApp() || window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true);
    setReady(true);
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  return { ready, installed, device, prompt, clearPrompt: useCallback(() => setPrompt(null), []) };
}

function Steps({ device, url }: { device: Device; url: string }) {
  if (device === "computer") {
    return (
      <div className="mt-4 text-center">
        <div className="mx-auto w-fit rounded-[18px] bg-white p-3 ring-1 ring-line"><QRCode value={url} size={176} fgColor="#0a0a0a" bgColor="#ffffff" /></div>
        <p className="mt-3 text-[14px] leading-snug text-sub">Point your phone&apos;s camera at this code, then follow the steps on your phone.</p>
        <p className="mt-2 break-all text-[12.5px] text-faint">{url}</p>
      </div>
    );
  }
  const steps = device === "ios"
    ? ["Tap the Share button at the bottom of Safari. It's the square with an arrow.", "Scroll down and tap “Add to Home Screen”.", "Tap Add, then open the app from your Home Screen and log in."]
    : ["Tap the ⋮ menu at the top right of Chrome.", "Tap “Add to Home screen” or “Install app”.", "Open the app from your Home Screen and log in."];
  return (
    <>
      <ol className="mt-4 space-y-3 text-[14.5px] leading-snug text-sub">
        {steps.map((t, i) => (
          <li key={t} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-black text-[12px] font-semibold text-white">{i + 1}</span>{t}</li>
        ))}
      </ol>
      {device === "ios" && <p className="mt-4 text-[12.5px] leading-snug text-faint">Don&apos;t see it? If this opened inside Instagram, Facebook or a text message, open this page in Safari first.</p>}
    </>
  );
}

function Sheet({ clinicName, slug, device, onClose }: { clinicName: string; slug: string; device: Device; onClose: () => void }) {
  const url = typeof window !== "undefined" ? `${window.location.origin}/${slug}` : `/${slug}`;
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] animate-fade bg-black/45" onClick={onClose}>
        <div role="dialog" aria-modal onClick={(e) => e.stopPropagation()} className="absolute inset-x-0 bottom-0 mx-auto max-w-md animate-sheet rounded-t-[26px] bg-white px-6 pt-6" style={{ paddingBottom: "calc(1.75rem + env(safe-area-inset-bottom, 0px))" }}>
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.015em]">Add {clinicName} to your phone</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-page"><IcClose className="h-4 w-4" /></button>
          </div>
          <Steps device={device} url={url} />
        </div>
      </div>
    </Portal>
  );
}

const storeLinks = (device: Device): [string, string][] =>
  device === "ios" ? [["Download on the App Store", APP_STORE_URL]]
    : device === "android" ? [["Get it on Google Play", PLAY_STORE_URL]]
      : [["Download on the App Store", APP_STORE_URL], ["Get it on Google Play", PLAY_STORE_URL]];

/** The store version of the sheet: download the MedSpa App, then find this clinic inside it. */
function StoreSheet({ clinicName, device, onClose }: { clinicName: string; device: Device; onClose: () => void }) {
  const steps = ["Download the free MedSpa App.", `Open it and search “${clinicName}”.`, "Sign in with your phone number."];
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] animate-fade bg-black/45" onClick={onClose}>
        <div role="dialog" aria-modal aria-labelledby="store-title" onClick={(e) => e.stopPropagation()} className="absolute inset-x-0 bottom-0 mx-auto max-w-md animate-sheet rounded-t-[26px] bg-white px-6 pt-6" style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}>
          <div className="flex items-start justify-between gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/medspa-app-icon.png" alt="" width={64} height={64} className="h-16 w-16 rounded-[16px] shadow-card" />
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-page"><IcClose className="h-4 w-4" /></button>
          </div>
          <h2 id="store-title" className="mt-4 text-[24px] font-semibold leading-tight tracking-[-0.015em]">Get {clinicName} in the app</h2>
          <p className="mt-1.5 text-[15px] leading-snug text-sub">Your rewards, gifts and offers work best in the MedSpa App.</p>
          <ol className="mt-4 space-y-3 text-[15px] leading-snug text-sub">
            {steps.map((t, i) => (
              <li key={t} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-black text-[12px] font-semibold text-white">{i + 1}</span>{t}</li>
            ))}
          </ol>
          <div className="mt-5 space-y-2.5">
            {storeLinks(device).map(([label, href]) => <a key={href} href={href} className="btn-ink">{label}</a>)}
          </div>
          <button type="button" onClick={onClose} className="mt-1 h-12 w-full text-[15px] text-sub">Continue in the browser</button>
        </div>
      </div>
    </Portal>
  );
}

/** Home, phones only. `store`: point to the MedSpa App in the stores (showcase clinics). */
export function InstallCard({ clinicName, slug, reportTo, store = false }: { clinicName: string; slug: string; reportTo?: string; store?: boolean }) {
  const { ready, installed, device, prompt, clearPrompt } = useInstall();
  // Lead-magnet audit, step 4: an instant preview's app running from the Home Screen counts as
  // "installed" for the owner's skip-ahead button. Once per phone.
  useEffect(() => {
    if (!installed || !reportTo || !slug.startsWith("pv-")) return;
    const k = `pv-installed-sent:${slug}`;
    try { if (localStorage.getItem(k)) return; } catch { /* still send */ }
    fetch(`${reportTo}/api/preview/progress`, { method: "POST", mode: "cors", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, event: "app_installed" }) })
      .then((r) => { if (r.ok) { try { localStorage.setItem(k, "1"); } catch { /* fine */ } } })
      .catch(() => {});
  }, [installed, reportTo, slug]);
  const key = `ms_install_dismissed_${slug}`;
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setHidden(localStorage.getItem(key) === "1"); } catch { setHidden(false); } }, [key]);
  const dismiss = () => { setHidden(true); try { localStorage.setItem(key, "1"); } catch { /* fine */ } };
  // Store mode: open the download sheet by itself, once per visit (a closed sheet stays closed until the next visit).
  useEffect(() => {
    if (!store || !ready || installed || device === "computer") return;
    const k = `ms_store_sheet_${slug}`;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* still show it */ }
    setOpen(true);
  }, [store, ready, installed, device, slug]);
  if (!ready || installed || device === "computer") return null;
  if (store) {
    return (
      <>
        <section className="relative mx-4 mt-5 flex items-center gap-3.5 rounded-[14px] bg-[#F4F5F6] p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/medspa-app-icon.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-[12px]" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold leading-tight">Get the MedSpa App</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-sub">Then search “{clinicName}”.</span>
          </span>
          <a href={storeLinks(device)[0][1]} className="h-9 shrink-0 rounded-[10px] bg-black px-4 text-[13.5px] font-semibold leading-9 text-white">Download</a>
        </section>
        {open && <StoreSheet clinicName={clinicName} device={device} onClose={() => setOpen(false)} />}
      </>
    );
  }
  if (hidden) return null;

  async function add() {
    if (!prompt) { setOpen(true); return; }
    await prompt.prompt();
    await prompt.userChoice.catch(() => null);
    clearPrompt();
  }

  return (
    <section className="relative mx-4 mt-5 rounded-[14px] bg-[#F4F5F6] p-4 pr-11">
      <button type="button" aria-label="Not now" onClick={dismiss} className="absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full"><IcClose className="h-3.5 w-3.5" /></button>
      <p className="text-[15px] font-semibold leading-tight">Keep {clinicName} on your phone</p>
      <p className="mt-1 text-[13px] leading-snug text-sub">Add the app to your Home Screen for your points, offers and reminders.</p>
      <button type="button" onClick={add} className="mt-3 h-9 rounded-[10px] bg-black px-4 text-[13.5px] font-semibold text-white">{prompt ? "Install" : "Show me how"}</button>
      {open && <Sheet clinicName={clinicName} slug={slug} device={device} onClose={() => setOpen(false)} />}
    </section>
  );
}

/** Profile, any device. On a computer it shows the QR code. */
export function InstallRow({ clinicName, slug }: { clinicName: string; slug: string }) {
  const { ready, installed, device, prompt, clearPrompt } = useInstall();
  const [open, setOpen] = useState(false);
  if (!ready || installed) return null;
  return (
    <li>
      <button type="button" onClick={async () => {
        if (!prompt) { setOpen(true); return; }
        await prompt.prompt();
        await prompt.userChoice.catch(() => null);
        clearPrompt();
      }} className="flex w-full items-center gap-3.5 px-4 py-4 text-left">
        <IcPhone className="h-5 w-5 text-sub" />
        <span className="flex-1 text-[15.5px] font-medium">Add the app to your phone</span>
        <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
      </button>
      {open && <Sheet clinicName={clinicName} slug={slug} device={device} onClose={() => setOpen(false)} />}
    </li>
  );
}
