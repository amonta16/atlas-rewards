import type { Metadata, Viewport } from "next";
import { HubClinic } from "@/components/team/hub";

/** CP-294 · a sample clinic in the Atlas Team hub demo (in memory, nothing is saved). */
export const metadata: Metadata = { title: "Atlas Team demo", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default function TeamDemoClinic({ params, searchParams }: { params: { id: string }; searchParams: { as?: string; tab?: string } }) {
  return <HubClinic mode={{ demo: true, asClinic: searchParams.as === "clinic" }} clinicId={params.id} initialTab={searchParams.tab === "launch" ? "launch" : "chat"} />;
}
