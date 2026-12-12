import type { Metadata } from "next";
import { siteBodyFontClass } from "@/lib/landing/site-font-body";
import "../../site.css";

/** /medspa/welcome — CP-295 · where a clinic lands after paying for Atlas from its checkout link. */
export const metadata: Metadata = { title: { absolute: "Welcome to Atlas" }, robots: { index: false, follow: false } };
export const viewport = { themeColor: "#F4F5F7" };

export default function Welcome({ searchParams }: { searchParams: { clinic?: string } }) {
  const clinic = (searchParams.clinic ?? "").slice(0, 80);
  return (
    <main className={`${siteBodyFontClass} grid min-h-[100dvh] place-items-center bg-[#F4F5F7] px-5`}>
      <div className="w-full max-w-md rounded-[28px] bg-white p-8 text-center shadow-[0_20px_60px_-30px_rgba(23,27,38,.35)]">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#E7F1EA] text-[#3F7457]">
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 12.5 4 4 8-9" /></svg>
        </span>
        <h1 className="mt-4 text-[26px] font-semibold tracking-[-0.02em] text-[#171B26]">You&apos;re in{clinic ? `, ${clinic}` : ""}!</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-[#6E7380]">Payment received. Your receipt is on its way by email. On your onboarding call we&apos;ll set up your account, connect payouts and load your treatments together.</p>
        <p className="mt-5 text-[13.5px] text-[#A3A7B0]">You can close this page.</p>
      </div>
    </main>
  );
}
