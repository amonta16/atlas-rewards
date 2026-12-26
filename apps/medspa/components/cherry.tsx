"use client";
/**
 * CP-325 · Cherry, the financing many California med spas offer. The button opens a short explainer,
 * then the clinic's own Cherry page. The patient fills in the whole application there: we never prefill
 * it, collect any of it or see the result (California Business & Professions Code 654.3 bars a clinic
 * and anyone acting for it from completing any part of a patient's credit application).
 */
import { useState } from "react";
import { IcClose } from "./icons";
import { Portal } from "./portal";

export function CherryMark() {
  return <span className="shrink-0 rounded-[8px] bg-white px-2.5 py-1.5 text-[12.5px] font-bold text-ink ring-1 ring-line">Cherry</span>;
}

export function CherryButton({ url, clinic, className, children }: { url: string; clinic: string; className: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const steps = [
    `Ask ${clinic} for a written treatment plan with the cost of each service.`,
    "Apply on Cherry's website. You fill in the application yourself.",
    "If you're approved, tell the front desk you'd like to use your Cherry plan.",
  ];
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      {open && (
        <Portal><div className="fixed inset-0 z-[60] animate-fade bg-black/45" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal aria-label="Pay over time with Cherry" onClick={(e) => e.stopPropagation()} className="absolute inset-x-0 bottom-0 mx-auto max-h-[92vh] max-w-md animate-sheet overflow-y-auto rounded-t-[26px] bg-white px-6 pt-6 text-left text-ink" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))" }}>
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.015em]">Pay over time with Cherry</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-page"><IcClose className="h-4 w-4" /></button>
            </div>
            <ol className="mt-4 space-y-3 text-[14.5px] leading-snug text-sub">
              {steps.map((t, i) => (
                <li key={t} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-black text-[12px] font-semibold text-white">{i + 1}</span>{t}</li>
              ))}
            </ol>
            <a href={url} target="_blank" rel="noopener noreferrer" className="btn-ink mt-6">Continue to Cherry</a>
            <p className="mt-4 text-[12.5px] leading-snug text-sub">Cherry is a separate company, not {clinic}. This is credit, and you may have to pay interest. Cherry and its lenders decide approval, rates and terms. You don&apos;t have to apply: you can pay {clinic} another way.</p>
          </div>
        </div></Portal>
      )}
    </>
  );
}
