import type { Metadata, Viewport } from "next";
import { HubHome } from "@/components/team/hub";

/** CP-294 · the Atlas Team hub with sample clinics, kept in memory (nothing is saved). ?as=clinic shows the clinic's side. */
export const metadata: Metadata = { title: "Atlas Team demo", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#F4F5F7" };

const TABS = ["chats", "clinics", "launches"] as const;

export default function TeamDemo({ searchParams }: { searchParams: { as?: string; tab?: string } }) {
  const tab = TABS.find((t) => t === searchParams.tab) ?? "chats";
  return <HubHome mode={{ demo: true, asClinic: searchParams.as === "clinic" }} initialTab={tab} />;
}
