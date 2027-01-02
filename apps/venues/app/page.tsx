import type { Metadata } from "next";
import { SitePage } from "@/components/site/site-page";
import { siteFontClass } from "@/lib/landing/site-fonts";
import { MEDSPA_FAQ } from "@/lib/landing/medspa-offer";
import { IOS_APP_URL } from "@/lib/landing/config";
import { DEMO_VIDEO } from "@/lib/landing/medspa-funnel";
import "./site.css";

/**
 * atlas-engine.app — CP-339: the med spa site is the home page, with the demo film at the top. /med-spas redirects
 * here (next.config.mjs). The all-business page that was here (CP-206, components/home) is retired; it's in git.
 *
 * CP-187: the brand site, med spa first.
 *
 * The previous root (family entertainment centers, CP-100 → CP-176) is kept
 * in components/landing/landing-page.tsx; venues are served by /venues.
 * This page wraps the new SitePage in the brand-site typefaces.
 */
const TITLE = "Atlas Engine: the 24/7 sales engine for your med spa";
const DESCRIPTION =
  "Your own patient app that tells each patient when she's due, banks memberships toward the next visit, and gives your front desk the list of who to call this week. Set up with you in about a week. Month to month.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "https://www.atlas-engine.app/" },
  openGraph: {
    title: TITLE, description: DESCRIPTION, url: "https://www.atlas-engine.app/", siteName: "Atlas Engine", type: "website", locale: "en_US",
    images: [{ url: DEMO_VIDEO.thumb, width: 1600, height: 900, alt: "Your med spa. Your app." }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [DEMO_VIDEO.thumb] },
  robots: { index: true, follow: true },
};

export const viewport = { themeColor: "#0B5FD6" };

export default function Page() {
  const jsonLd = [
    { "@context": "https://schema.org", "@type": "Organization", name: "Atlas Engine", url: "https://www.atlas-engine.app/", logo: "https://www.atlas-engine.app/atlas-icon-512.png", email: "andrew@atlas-engine.app" },
    {
      "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Atlas Engine", applicationCategory: "BusinessApplication", operatingSystem: "iOS, Web",
      description: DESCRIPTION, url: "https://www.atlas-engine.app/", installUrl: IOS_APP_URL,
      offers: { "@type": "Offer", availability: "https://schema.org/InStock", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org", "@type": "VideoObject", name: "Atlas Engine: the whole med spa app in action", description: DEMO_VIDEO.sub,
      thumbnailUrl: `https://www.atlas-engine.app${DEMO_VIDEO.thumb}`, contentUrl: `https://www.atlas-engine.app${DEMO_VIDEO.src}`,
      uploadDate: "2026-12-31", duration: "PT10M31S",
    },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: MEDSPA_FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className={siteFontClass}><SitePage /></div>
    </>
  );
}
