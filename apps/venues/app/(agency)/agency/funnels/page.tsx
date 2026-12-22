import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { previewDb, previewUrl, TOUR_LIKE } from "@/lib/preview/store";
import { SITE_ORIGIN } from "@/lib/landing/medspa-funnel";
import { FUNNEL_GROUPS } from "@/lib/funnels";
import { FunnelCard } from "@/components/agency/funnel-card";
import { LeadMagnetFolder } from "@/components/agency/lead-magnet-funnel";
import { LEAD_MAGNET_RANGES as RANGES, leadMagnetStages, MEDSPA_ORIGIN as MED } from "@/lib/funnel-stages";

async function counts() {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const db = previewDb();
  const [pv, ml, dr, latest] = await Promise.all([
    db.from("app_previews").select("id", { count: "exact", head: true }).gte("contact_at", since),
    db.from("landing_leads").select("id", { count: "exact", head: true }).gte("created_at", since).neq("source", "app_preview").like("path", "/medspa%"),
    db.from("landing_demo_requests").select("id", { count: "exact", head: true }).gte("created_at", since),
    db.from("app_previews").select("slug, business_name").not("slug", "like", TOUR_LIKE).in("status", ["ready", "claimed"]).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1),
  ]);
  const last = ((latest.data ?? []) as { slug: string; business_name: string }[])[0] ?? null;
  return {
    stats: { preview_leads: pv.count ?? null, medspa_leads: ml.count ?? null, demo_requests: dr.count ?? null } as Record<string, number | null>,
    latest: last ? { name: last.business_name, url: previewUrl(last.slug) } : null,
  };
}

export default async function FunnelsPage({ searchParams }: { searchParams?: { days?: string } }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roleRows } = await supabase.from("business_users").select("role").eq("user_id", user.id).eq("role", "agency_admin").limit(1);
  if (!roleRows?.length) redirect("/agency");

  const { stats, latest } = await counts().catch(() => ({ stats: {} as Record<string, number | null>, latest: null }));
  const days = (RANGES as readonly number[]).includes(Number(searchParams?.days)) ? Number(searchParams?.days) : 30;
  const lm = await leadMagnetStages(days).catch((e) => { console.error("[funnels] lead magnet stages", e); return null; });
  const n = (id: string) => lm?.stages.find((x) => x.id === id)?.n ?? null;
  const ex = lm?.latest ?? null;
  const steps: Array<{ name: string; path?: string; href?: string; what: string; thumb?: boolean; stat: { label: string; value: number | null } }> = [
    { name: "1 · Lead magnet (the ad lands here)", path: "/medspa/app", what: "Blue page with one search box: they type their spa's name (or website) and hit Build my app. No form first.", thumb: true, stat: { label: "visitors", value: n("visit") } },
    { name: "2 · Building their app", href: `${SITE_ORIGIN}/medspa/app`, what: "The blue scan screen: reading the website, logo, colors, treatments. About a minute, then straight into their app.", stat: { label: "built", value: n("built") } },
    { name: "3 · Their app preview", href: ex ? previewUrl(ex.slug) : `${MED}/demo`, what: `Their own app in a phone, a Book my free call button, and the email unlock.${ex ? ` Example: ${ex.name}.` : ""}`, stat: { label: "left email", value: n("unlock") } },
    { name: "4 · The 3 launch bonuses", href: ex ? `${previewUrl(ex.slug)}#pv-bonus` : `${MED}/demo`, what: "On the preview: a 72-hour countdown bar, 3 bonus tiles under the phone and the full stack lower down. Booking in time claims them.", stat: { label: "clicked Book", value: n("book") } },
    { name: "5 · Booking page + calendar", path: ex ? `/medspa/book/${ex.slug}` : undefined, href: ex ? undefined : `${SITE_ORIGIN}/medspa/app`, what: "A 4-step quiz, one question per screen: role, practice today, name (and email only if we don't have it), mobile. Then the calendar on the same page. The 3 bonuses show as small prizes above every step.", thumb: !!ex, stat: { label: "booked", value: n("booked") } },
    { name: "6 · Not finished yet: video + confirm", path: ex?.token ? `/medspa/confirm/${ex.token}` : undefined, href: ex?.token ? undefined : `${SITE_ORIGIN}/medspa/app`, what: "Right after booking: “Wait, your call isn't confirmed yet.” Watch the short video, tap Yes, I'll be there, add to calendar. Set the video with PRECALL_VIDEO_URL.", thumb: !!ex?.token, stat: { label: "confirmed", value: n("confirm") } },
  ];

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Funnels</h1>
      <p className="mt-1 text-sm text-slate-600">Everything live, in one place. The first folder is the med spa ad funnel, step by step. Click a card to open it; copy the ad link straight into Meta. Lead counts are the last 7 days.</p>

      {/* CP-280: the med spa ad funnel as one folder: every step + the funnel chart */}
      {lm && (
        <LeadMagnetFolder stages={lm.stages} days={days} ranges={RANGES}
          note={lm.stages.some((x) => x.n === null) ? "Some stages show “–”: their table isn't there yet (SQL not applied)." : null}>
          {steps.map((st) => (
            <FunnelCard key={st.name} name={st.name} what={st.what}
              href={st.href ?? `${SITE_ORIGIN}${st.path}`} thumbPath={st.thumb && st.path ? st.path : null}
              adLink={st.path === "/medspa/app" ? `${SITE_ORIGIN}/medspa/app?utm_source=meta&utm_campaign=ms_preview&utm_content=` : null}
              stat={st.stat} />
          ))}
        </LeadMagnetFolder>
      )}

      {FUNNEL_GROUPS.filter((g) => g.id !== "medspa").map((g) => (
        <section key={g.id} className="mt-8">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{g.label}</h2>
          <div className="mt-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {g.funnels.map((f) => (
              <FunnelCard
                key={f.id}
                name={f.name}
                what={f.what}
                href={f.url ?? `${SITE_ORIGIN}${f.path}`}
                thumbPath={f.thumb && f.path ? f.path : null}
                adLink={f.ad ? `${SITE_ORIGIN}${f.ad}` : null}
                stat={f.stat ? { label: f.stat === "demo_requests" ? "demo requests" : "leads", value: stats[f.stat] ?? null } : null}
              />
            ))}
            {g.id === "apps" && latest && (
              <FunnelCard name="Latest app preview" what={`The newest preview a med spa built: ${latest.name}.`} href={latest.url} thumbPath={null} adLink={null} stat={null} />
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
