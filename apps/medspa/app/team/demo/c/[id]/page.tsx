import type { Metadata, Viewport } from "next";
import { HubClinic } from "@/components/team/hub";

/** CP-294 · a sample clinic in the Atlas Team hub demo (in memory, nothing is saved). */
export const metadata: Metadata = { title: "Atlas Team demo", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

const TREATMENTS = [
  { id: "hydrafacial", name: "HydraFacial" }, { id: "botox", name: "Botox" }, { id: "filler", name: "Lip filler" },
  { id: "laser", name: "Laser hair removal" }, { id: "microneedling", name: "Microneedling" },
];

export default function TeamDemoClinic({ params, searchParams }: { params: { id: string }; searchParams: { as?: string; tab?: string } }) {
  return <HubClinic mode={{ demo: true, asClinic: searchParams.as === "clinic" }} clinicId={params.id} treatments={TREATMENTS} initialTab={searchParams.tab === "content" ? "content" : "chat"} />;
}
