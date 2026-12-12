import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { createClient, getCachedUser } from "@atlas/core/supabase/server";
import { TeamLogin } from "@/components/team/team-login";
import { HubClinic } from "@/components/team/hub";

/** CP-294 · one clinic in the Atlas Team hub: group chat + launch checklist. Access is checked by the hub RPCs. */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Atlas Team", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default async function TeamClinic({ params, searchParams }: { params: { slug: string }; searchParams: { tab?: string } }) {
  const user = await getCachedUser().catch(() => null);
  if (!user) return <TeamLogin />;
  const { data } = await createClient().from("businesses").select("id").eq("slug", params.slug).maybeSingle();
  const id = (data as { id?: string } | null)?.id;
  if (!id) notFound();
  return <HubClinic mode={{ demo: false }} clinicId={id} initialTab={searchParams.tab === "launch" ? "launch" : "chat"} />;
}
