"use client";
/**
 * CP-334 · Cart → "Payment method": one card per way to pay, and Klarna's four payments when Klarna is chosen.
 * Payment itself happens on Stripe's page. Apple Pay is part of Stripe's card checkout, so it is only offered
 * where the phone can use it, and the server treats it as "card".
 */
import { useEffect, useRef, useState } from "react";
import { FINANCING_LIMITS, PAY_IN_4_MAX, splitInFour, type FinancingMethod } from "@/lib/medspa";
import { nativePlatform } from "@/lib/native";
import { ApplePayMark, KlarnaMark, VisaMark } from "./pay-marks";

export type PayMethod = "card" | "apple_pay" | FinancingMethod;

const MARK: Record<PayMethod, React.ReactNode> = {
  card: <VisaMark />,
  apple_pay: <ApplePayMark />,
  klarna: <KlarnaMark />,
  affirm: <span className="text-[16px] font-bold leading-none">affirm</span>,
};
const LABEL: Record<PayMethod, string> = { card: "Card", apple_pay: "Apple Pay", klarna: FINANCING_LIMITS.klarna.label, affirm: FINANCING_LIMITS.affirm.label };
const COLS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2" };
const WHEN = ["Today", "In 2 weeks", "In 4 weeks", "In 6 weeks"];

const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Can this phone use Apple Pay on Stripe's page? The iPhone app opens that page in the phone's browser, so it can. */
export function useApplePay(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (nativePlatform() === "ios") { setOk(true); return; }
    try {
      const session = (window as unknown as { ApplePaySession?: { canMakePayments(): boolean } }).ApplePaySession;
      setOk(!!session?.canMakePayments());
    } catch { /* blocked here: leave it off */ }
  }, []);
  return ok;
}

export function PayMethodPicker({ methods, value, onChange, totalCents, disabled }: {
  methods: PayMethod[]; value: PayMethod; onChange: (m: PayMethod) => void; totalCents: number; disabled: boolean;
}) {
  const details = useRef<HTMLDivElement>(null);
  const shown = useRef(value);
  // The cards sit low in the cart: bring what the choice means into view (not on opening).
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    details.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [value]);
  return (
    <section className="mt-6">
      <h3 id="pay-method" className="text-[17px] font-semibold">Payment method</h3>
      <div role="radiogroup" aria-labelledby="pay-method" className={`mt-3 grid gap-2 ${COLS[methods.length] ?? "grid-cols-3"}`}>
        {methods.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={value === m} disabled={disabled} onClick={() => onChange(m)}
            className={`flex h-[84px] min-w-0 flex-col items-start justify-between rounded-[13px] bg-white p-2.5 text-left transition active:scale-[0.97] ${value === m ? "ring-2 ring-inset ring-black" : "ring-1 ring-inset ring-[#E2E5EA]"}`}>
            <span className="flex h-7 items-center">{MARK[m]}</span>
            <span className="text-[15px] font-medium leading-none tracking-[-0.01em]">{LABEL[m]}</span>
          </button>
        ))}
      </div>
      <div ref={details} aria-live="polite" className="scroll-mb-4">
        {value === "klarna" && totalCents <= PAY_IN_4_MAX ? <PayInFour totalCents={totalCents} />
          : <p className="mt-3 rounded-[12px] bg-[#F4F5F6] px-3.5 py-3 text-[14.5px] leading-snug text-sub">{note(value)}</p>}
      </div>
    </section>
  );
}

function note(m: PayMethod): string {
  if (m === "card") return "Enter your card on the next screen.";
  if (m === "apple_pay") return "Choose Apple Pay on the next screen.";
  return `${LABEL[m]} shows the plans you can choose from on the next screen, before you agree. Approval is up to ${LABEL[m]}, and some plans charge interest.`;
}

function PayInFour({ totalCents }: { totalCents: number }) {
  const parts = splitInFour(totalCents);
  const even = parts[0] === parts[3];
  return (
    <div className="mt-3 animate-rise rounded-[14px] bg-[#FAFAFB] p-3.5 ring-1 ring-inset ring-[#ECEEF1]">
      <p className="text-[16.5px] font-semibold leading-tight">4 interest-free payments</p>
      <p className="mt-1 text-[14.5px] text-sub">Pay {even ? "" : "about "}{usd(parts[3])} every 2 weeks.</p>
      <ol className="relative mt-3.5 grid grid-cols-4">
        <span aria-hidden className="absolute bottom-[4px] left-1 right-[calc(25%-4px)] border-t-2 border-dotted border-[#C9CDD4]" />
        {parts.map((c, i) => (
          <li key={WHEN[i]} className="min-w-0">
            <span className="block text-[15px] font-semibold leading-tight tabular-nums">{usd(c)}</span>
            <span className="mt-0.5 block whitespace-nowrap text-[12.5px] text-sub">{WHEN[i]}</span>
            <span aria-hidden className={`relative mt-2.5 block h-2.5 w-2.5 rounded-full ring-[3px] ring-[#FAFAFB] ${i === 0 ? "bg-black" : "bg-[#9AA0AA]"}`} />
          </li>
        ))}
      </ol>
      <p className="mt-3.5 text-[13.5px] leading-snug text-sub">Subject to Klarna&apos;s approval. Klarna shows your final plan and amounts before you agree.</p>
    </div>
  );
}
