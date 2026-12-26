import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { createClient, getCachedUser } from "@atlas/core/supabase/server";
import { TeamLogin } from "@/components/team/team-login";
import { HubClinic } from "@/components/team/hub";
import { getClinic } from "@/lib/clinic";
import { atlasContext } from "@/lib/atlas-context";

/** CP-294/295 · one clinic in the Atlas Team hub: group chat + content pool. Access is checked by the hub RPCs and pool RLS. */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Atlas Team", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

const TABS = ["chat", "atlas", "content"] as const;

export default async function TeamClinic({ params, searchParams }: { params: { slug: string }; searchParams: { tab?: string } }) {
  const user = await getCachedUser().catch(() => null);
  if (!user) return <TeamLogin />;
  const { data } = await createClient().from("businesses").select("id, medspa_config").eq("slug", params.slug).maybeSingle();
  const row = data as { id?: string; medspa_config?: { treatments?: { id?: string; name?: string }[] } | null } | null;
  if (!row?.id) notFound();
  const treatments = (Array.isArray(row.medspa_config?.treatments) ? row.medspa_config!.treatments! : [])
    .filter((t): t is { id: string; name: string } => typeof t?.id === "string" && typeof t?.name === "string")
    .map((t) => ({ id: t.id, name: t.name }));
  // CP-326: the Atlas tab. A clinic the desk can't open just doesn't get one.
  const clinic = await getClinic(params.slug).catch(() => null);
  const atlas = clinic && clinic.id === row.id ? atlasContext(clinic) : null;
  return <HubClinic mode={{ demo: false }} clinicId={row.id} treatments={treatments} atlas={atlas} initialTab={TABS.find((t) => t === searchParams.tab) ?? "chat"} />;
}
