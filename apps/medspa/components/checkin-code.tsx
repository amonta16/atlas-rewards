"use client";
/** "Check-in code": the patient's QR for the front desk (it opens their profile at the desk). */
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import QRCode from "react-qr-code";
import { IcClose, IcNext, IcQr } from "./icons";
import { Portal } from "./portal";

export function CheckinCode({ code, name, clinic, points = 0, variant = "pill", startOpen = false }: {
  code: string; name: string | null; clinic: string; variant?: "pill" | "row" | "pass";
  /** Points a visit earns here, for the line under the code. */
  points?: number;
  /** CP-342: /profile?code=1 (the old Scan links) lands with the code already showing. */
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const router = useRouter(), path = usePathname() ?? "", query = useSearchParams();
  // Closing it tidies the address, so a refresh or Back doesn't open the code again.
  const close = () => { setOpen(false); if (query?.get("code")) router.replace(path, { scroll: false }); };
  return (
    <>
      {variant === "pass" ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-5 flex w-full items-center gap-4 rounded-card bg-white p-4 text-left shadow-card transition active:scale-[0.99]">
          <span aria-hidden className="shrink-0 rounded-[12px] p-2 ring-1 ring-line"><QRCode value={code} size={64} fgColor="#0a0a0a" bgColor="#ffffff" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[18.5px] font-semibold leading-tight">My code</span>
            <span className="mt-1 block text-[15.5px] leading-snug text-sub">Show it at the front desk{points > 0 ? ` to earn ${points} points for your visit` : " to check in"}.</span>
          </span>
          <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
        </button>
      ) : variant === "pill" ? (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[15.5px] font-semibold text-ink"><IcQr className="h-[18px] w-[18px]" />Check-in code</button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3.5 px-4 py-4 text-left">
          <IcQr className="h-5 w-5 text-sub" /><span className="flex-1 text-[17px] font-medium">My check-in code</span><span className="font-mono text-[14.5px] text-faint">{code}</span>
        </button>
      )}
      {open && (
        <Portal><div className="fixed inset-0 z-[60] grid animate-fade place-items-center bg-black/45 px-6" onClick={close}>
          <div role="dialog" aria-modal aria-label="My code" className="relative w-full max-w-[340px] animate-rise rounded-[24px] bg-white p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-page"><IcClose className="h-4 w-4" /></button>
            <p className="eyebrow">Check in at {clinic}</p>
            <h2 className="mt-2 text-[24px] font-semibold leading-tight">{name ?? "Your code"}</h2>
            <div className="mx-auto mt-5 w-fit rounded-[18px] bg-white p-3 ring-1 ring-line"><QRCode value={code} size={176} fgColor="#0a0a0a" bgColor="#ffffff" /></div>
            <p className="mt-4 font-mono text-[27px] font-semibold tracking-[0.18em]">{code}</p>
            <p className="mt-2 text-[14.5px] text-sub">Show this at the front desk{points > 0 ? ` to earn ${points} points for your visit` : " to check in"}.</p>
          </div>
        </div></Portal>
      )}
    </>
  );
}
