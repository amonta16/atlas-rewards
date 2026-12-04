/**
 * lib/funnel-stages.ts — CP-280 · the numbers behind Admin → Funnels → "Lead magnet for ads". Server only.
 */
import { previewDb } from "@/lib/preview/store";
import type { FunnelStage } from "@/components/agency/lead-magnet-funnel";

export const LEAD_MAGNET_RANGES = [7, 30, 90] as const;
export const MEDSPA_ORIGIN = (process.env.NEXT_PUBLIC_MEDSPA_ORIGIN ?? "https://med.atlas-engine.app").replace(/\/$/, "");

/**
 * CP-280 · the lead magnet's stages for the folder chart: how many owners reached each step in the range.
 * Each count stands alone (a stage reached in the range), so a later step can include owners who started
 * before it. Missing tables (SQL not applied) show "–", never an error.
 */
export async function leadMagnetStages(days: number): Promise<{ stages: FunnelStage[]; latest: { slug: string; name: string; token: string | null } | null }> {
  const db = previewDb();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const cnt = (r: { count: number | null; error: unknown }) => (r.error ? null : r.count ?? 0);
  const demo = () => db.from("landing_demo_requests").select("id", { count: "exact", head: true }).like("source", "preview_book%").gte("created_at", since).not("slot_start", "is", null);
  const ev = (e: string) => db.from("preview_events").select("preview_id", { count: "exact", head: true }).eq("event", e).gte("first_at", since);
  const [visits, built, rendered, unlocked, bookClicked, opened, answered, named, form, booked, viewed, watched, confirmed, showed, paid, latest, tok] = await Promise.all([
    db.from("funnel_visits").select("visitor_id").eq("path", "/medspa/app").gte("created_at", since).limit(50000),
    db.from("app_previews").select("id", { count: "exact", head: true }).eq("source", "auto").gte("created_at", since),
    db.from("preview_events").select("preview_id", { count: "exact", head: true }).eq("event", "app_rendered").gte("first_at", since),
    db.from("app_previews").select("id", { count: "exact", head: true }).not("contact_at", "is", null).gte("contact_at", since),
    ev("book_clicked"),
    ev("book_opened"),
    ev("book_answered"),
    ev("book_named"),
    db.from("landing_leads").select("id", { count: "exact", head: true }).like("source", "preview_book%").gte("created_at", since),
    demo(),
    demo().not("precall_viewed_at", "is", null),
    demo().gt("video_pct", 0),
    demo().not("confirmed_at", "is", null),
    demo().in("outcome", ["showed", "paid"]),
    demo().eq("outcome", "paid"),
    db.from("app_previews").select("slug, business_name").eq("source", "auto").in("status", ["ready", "claimed"]).gt("expires_at", new Date().toISOString()).neq("area_open", false).order("created_at", { ascending: false }).limit(1),
    db.from("landing_demo_requests").select("confirm_token").not("confirm_token", "is", null).not("slot_start", "is", null).order("created_at", { ascending: false }).limit(1),
  ]);
  const v = visits.error ? null : new Set(((visits.data ?? []) as { visitor_id: string }[]).map((x) => x.visitor_id)).size;
  const stages: FunnelStage[] = [
    { id: "visit", label: "Visited the lead magnet", page: "/medspa/app", n: v, hint: "Unique visitors from any source." },
    { id: "built", label: "Built their app", page: "/medspa/app → scan", n: cnt(built), hint: "Picked their spa (or typed their website)." },
    { id: "seen", label: "Saw their app", page: "med.atlas-engine.app/p/<spa>", n: cnt(rendered) },
    { id: "unlock", label: "Left their email", page: "App preview · unlock sheet", n: cnt(unlocked), hint: "The opt-in: email + zip, after the app is on screen." },
    { id: "book", label: "Clicked Book", page: "App preview · Book my free call", n: cnt(bookClicked), hint: "Any Book button: top, bonuses, call offer, P.S." },
    { id: "opened", label: "Opened the booking page", page: "/medspa/book/<spa>", n: cnt(opened), hint: "Counted since CP-284 (Dec 2026)." },
    { id: "answered", label: "Answered the 2 questions", page: "/medspa/book/<spa> · quiz steps 1–2", n: cnt(answered), hint: "Role and where the practice is today." },
    { id: "named", label: "Gave their name", page: "/medspa/book/<spa> · quiz step 3", n: cnt(named) },
    { id: "form", label: "Gave their mobile", page: "/medspa/book/<spa> · quiz step 4", n: cnt(form), hint: "The lead is saved here; qualified owners see the calendar." },
    { id: "booked", label: "Picked a call time", page: "/medspa/book/<spa> · calendar", n: cnt(booked) },
    { id: "precall", label: "Opened the confirm page", page: "/medspa/confirm/<token>", n: cnt(viewed), hint: "“Not finished yet” page with the video." },
    { id: "video", label: "Played the video", page: "/medspa/confirm/<token>", n: cnt(watched), hint: "Counted for Vimeo videos (YouTube can't report plays)." },
    { id: "confirm", label: "Confirmed (Yes, I'll be there)", page: "/medspa/confirm/<token>", n: cnt(confirmed) },
    { id: "showed", label: "Showed up", page: "Call outcome (from the reminder email)", n: cnt(showed) },
    { id: "paid", label: "Paid", page: "Call outcome", n: cnt(paid) },
  ];
  const l = ((latest.data ?? []) as { slug: string; business_name: string }[])[0];
  const t = ((tok.data ?? []) as { confirm_token: string }[])[0];
  return { stages, latest: l ? { slug: l.slug, name: l.business_name, token: t?.confirm_token ?? null } : null };
}

/**
 * /agency/funnels — CP-235 · a bird's-eye view of every funnel and site we run.
 * Live thumbnail, one-click open, the ad link to copy, and leads in the last 7 days.
 * Not a builder: pages live in code; add new ones to lib/funnels.ts.
 * agency_admin only (checked here; the sidebar flag is cosmetic).
 */
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

