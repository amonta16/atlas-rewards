import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MedspaStartPage } from "@/components/medspa/medspa-start-page";
import { MetaPixel } from "@/components/venues/meta-pixel";
import { siteBodyFontClass as siteFontClass } from "@/lib/landing/site-font-body"; // CP-251: no display serif on funnel pages
import "../../site.css";

/**
 * /medspa/start — CP-202 · the funnel as its own page (quiz first, no landing page).
 *   Ad set B points here directly (less friction); the /medspa landing page's
 *   buttons land here too (?from=landing&hero=<arm>), so both arms share one funnel.
 *   /medspa/start?lead=<id> (the "times still open" email) opens on the calendar.
 */
const TITLE = "Pick your walkthrough time · Atlas Engine for med spas";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: "Pick a time for your Atlas walkthrough.",
  alternates: { canonical: "https://www.atlas-engine.app/medspa/start" },
  robots: { index: false, follow: false },
  openGraph: { title: TITLE, url: "https://www.atlas-engine.app/medspa/start", siteName: "Atlas Engine", type: "website", images: [{ url: "/atlas-icon-512.png", width: 512, height: 512, alt: "Atlas Engine" }] },
};
export const viewport = { themeColor: "#0B5FD6" };

/**
 * CP-282: the area quiz ("Is your area still open?") is retired with the one-med-spa-per-area offer.
 * Only /medspa/start?lead=<id> stays (old "your times are still open" emails open the calendar);
 * everything else goes to the instant app preview, keeping the ad's UTMs.
 */
export default function Page({ searchParams }: { searchParams?: Record<string, string | string[] | undefined> }) {
  const lead = typeof searchParams?.lead === "string" && /^[0-9a-f-]{36}$/i.test(searchParams.lead) ? searchParams.lead : null;
  if (!lead) {
    const keep = new URLSearchParams();
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "fbclid"]) { const v = searchParams?.[k]; if (typeof v === "string") keep.set(k, v.slice(0, 200)); }
    redirect(`/medspa/app${keep.size ? `?${keep.toString()}` : ""}`);
  }
  return (
    <>
      <MetaPixel />
      <div className={siteFontClass}><MedspaStartPage /></div>
    </>
  );
}
