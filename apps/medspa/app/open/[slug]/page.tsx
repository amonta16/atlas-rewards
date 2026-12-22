import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getClinic } from "@/lib/clinic";
import { TOUR_SLUG_RE } from "@/lib/open-app";
import { OpenInApp } from "@/components/open-in-app";

/** /open/<slug> — CP-323 · the "Show their app" link on the team's route page: opens a pitch app in the MedSpa App. */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Open in the MedSpa App", robots: { index: false, follow: false } };

export default async function OpenPage({ params }: { params: { slug: string } }) {
  const slug = params.slug.toLowerCase();
  if (!TOUR_SLUG_RE.test(slug)) notFound();
  const clinic = await getClinic(slug);
  if (!clinic) notFound();
  return <OpenInApp slug={slug} name={clinic.name} logoUrl={clinic.logoUrl} />;
}
