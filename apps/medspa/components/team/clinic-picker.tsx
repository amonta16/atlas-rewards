"use client";
/**
 * CP-293 · Atlas Team: pick the clinic to open. The choice is remembered
 * (cookie, a year) so the app opens straight to that clinic's desk next time.
 */
import { useState } from "react";
import Link from "next/link";
import { IcNext, IcOut, IcSearch } from "../icons";
import { TeamMark } from "./team-login";

export const TEAM_CLINIC_COOKIE = "atlas_team_clinic";
export type TeamClinic = { slug: string; name: string; iconUrl: string | null; role: string };

const ROLE: Record<string, string> = { business_staff: "Front desk", business_manager: "Manager", agency_admin: "Atlas admin" };

function remember(slug: string) {
  document.cookie = `${TEAM_CLINIC_COOKIE}=${encodeURIComponent(slug)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax; Secure`;
}

export function ClinicPicker({ clinics, email, adminCount }: { clinics: TeamClinic[]; email: string | null; adminCount: number }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const shown = query ? clinics.filter((c) => c.name.toLowerCase().includes(query) || c.slug.includes(query)) : clinics;

  return (
    <div className="min-h-[100dvh] bg-[#F4F5F7] px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+32px)]">
      <div className="mx-auto w-full max-w-[460px]">
        <TeamMark />
        <h1 className="mt-5 text-center text-[24px] font-semibold tracking-[-0.02em]">{clinics.length ? "Which clinic?" : "No clinic yet"}</h1>
        {email && <p className="mt-1 text-center text-[13.5px] text-sub">Signed in as {email}</p>}

        {clinics.length === 0 ? (
          <div className="mt-6 rounded-[24px] bg-white p-6 text-center shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]">
            <p className="text-[14.5px] text-sub">This account isn&apos;t on a clinic&apos;s team. Ask your manager to add you under Front desk → Team, then open the app again.</p>
          </div>
        ) : (
          <>
            {clinics.length > 6 && (
              <label className="relative mt-6 block">
                <IcSearch className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={adminCount ? `Search ${clinics.length} clinics` : "Search"} className="h-12 w-full rounded-[14px] bg-white pl-11 pr-4 text-[15px] ring-1 ring-line placeholder:text-faint" />
              </label>
            )}
            <ul className="mt-4 overflow-hidden rounded-[24px] bg-white shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]">
              {shown.map((c, i) => (
                <li key={c.slug} className={i ? "border-t border-line" : ""}>
                  <a href={`/${c.slug}/desk`} onClick={() => remember(c.slug)} className="flex items-center gap-3.5 px-4 py-3.5 active:bg-page">
                    {c.iconUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={c.iconUrl} alt="" className="h-11 w-11 shrink-0 rounded-[12px] object-cover ring-1 ring-line" />
                      : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-ink text-[16px] font-semibold text-white">{c.name.slice(0, 1).toUpperCase()}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15.5px] font-semibold">{c.name}</span>
                      <span className="block text-[12.5px] text-sub">{ROLE[c.role] ?? "Team"}</span>
                    </span>
                    <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
                  </a>
                </li>
              ))}
              {shown.length === 0 && <li className="px-4 py-6 text-center text-[14px] text-sub">No clinic matches &ldquo;{q}&rdquo;.</li>}
            </ul>
          </>
        )}

        <Link href="/auth/signout?next=/team" prefetch={false} className="mx-auto mt-6 flex w-fit items-center gap-1.5 text-[13.5px] font-medium text-sub">
          <IcOut className="h-4 w-4" />Sign out
        </Link>
      </div>
    </div>
  );
}
