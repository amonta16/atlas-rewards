import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PitchApps, type PitchAppRow } from "@/components/preview/pitch-apps";
import { previewDb, TOUR_LIKE, tourOpenUrl, tourUrl } from "@/lib/preview/store";

/** /agency/pitch-apps — CP-323 · build a med spa's app before a door visit. agency_admin only (checked here on the server). */
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function PitchAppsPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roleRows } = await supabase.from("business_users").select("role").eq("user_id", user.id).eq("role", "agency_admin").limit(1);
  if (!roleRows?.length) redirect("/agency");

  const { data, error } = await previewDb().from("app_previews")
    .select("id, slug, business_name, website, status, build_error, treatments_are_examples, logo_is_monogram, built_at, created_at")
    .like("slug", TOUR_LIKE).order("created_at", { ascending: false }).limit(500);
  const rows = ((data ?? []) as Omit<PitchAppRow, "url" | "open_url">[]).map((r) => ({ ...r, url: tourUrl(r.slug), open_url: tourOpenUrl(r.slug) }));

  return (
    <div className="mx-auto max-w-6xl p-6 lg:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Pitch apps</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        Build a med spa&apos;s app before you walk in. Opens straight into their app: no sales page, bonuses or expiry, and none of it counts in the ad funnel. The gifts, membership and rewards inside are examples.
      </p>
      {error && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Couldn&apos;t load the apps: {error.message}</p>}
      <PitchApps rows={rows} />
    </div>
  );
}
