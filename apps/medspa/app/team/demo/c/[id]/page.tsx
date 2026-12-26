import type { Metadata, Viewport } from "next";
import { HubClinic } from "@/components/team/hub";
import { getClinic } from "@/lib/clinic";
import { atlasContext } from "@/lib/atlas-context";

/** CP-294 · a sample clinic in the Atlas Team hub demo (in memory, nothing is saved). */
export const metadata: Metadata = { title: "Atlas Team demo", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

const TREATMENTS = [
  { id: "hydrafacial", name: "HydraFacial" }, { id: "botox", name: "Botox" }, { id: "filler", name: "Lip filler" },
  { id: "laser", name: "Laser hair removal" }, { id: "microneedling", name: "Microneedling" },
];

const TABS = ["chat", "atlas", "content"] as const;

export default async function TeamDemoClinic({ params, searchParams }: { params: { id: string }; searchParams: { as?: string; tab?: string } }) {
  const sample = await getClinic("demo"); // the built-in example clinic: nothing is read or saved
  return <HubClinic mode={{ demo: true, asClinic: searchParams.as === "clinic" }} clinicId={params.id} treatments={TREATMENTS} atlas={sample ? atlasContext(sample) : null} initialTab={TABS.find((t) => t === searchParams.tab) ?? "chat"} />;
}
