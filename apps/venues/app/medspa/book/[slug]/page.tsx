import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MetaPixel } from "@/components/venues/meta-pixel";
import { PreviewBooker } from "@/components/medspa/preview-booker";
import { AppPhoneStill } from "@/components/medspa/app-phone-still";
import { recordEvent } from "@/lib/preview/events";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteBodyFontClass as siteFontClass } from "@/lib/landing/site-font-body"; // CP-251: no display serif on funnel pages
import { getPreviewBySlug, isExpired, SLUG_RE } from "@/lib/preview/store";
import "../../../site.css";

/**
 * /medspa/book/<slug> — CP-246 · the Launch Plan call, booked straight from a preview.
 * Every "Book" link on a preview goes through /medspa/walkthrough/<slug> (which counts the click)
 * and lands here. No preview or an expired one → /medspa/app to build a new one.
 * The owner's email is never put on this page; the lead API reads it from the preview.
 * CP-284: a still page (the poster image, not the video background), the booking quiz, and on a computer a
 * still phone of their own app beside it. Opening the page is counted (book_opened) for Admin → Funnels.
 */
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: { absolute: "Book your Launch Plan call · Atlas Engine" },
  description: "A 20-minute call with Andrew: your overdue-patient number, your first 3 automations and your launch plan in writing.",
  robots: { index: false, follow: false },
};
export const viewport = { themeColor: "#0B5FD6" };

export default async function Page({ params, searchParams }: { params: { slug: string }; searchParams?: { src?: string } }) {
  const slug = (params.slug ?? "").toLowerCase();
  // CP-282: no preview or an expired one → build a fresh one (the per-area waitlist is gone).
  if (!SLUG_RE.test(slug)) redirect("/medspa/app");
  const row = await getPreviewBySlug(slug).catch(() => null);
  if (!row || isExpired(row)) redirect("/medspa/app");

  // Came back after answering already? Open on the calendar (or "already booked").
  let lead: { id: string; first: string; qualified: boolean; booked: boolean } | null = null;
  if (row.landing_lead_id) {
    const { data } = await createAdminClient().from("landing_leads").select("id, name, qualified, demo_request_id").eq("id", row.landing_lead_id).maybeSingle();
    if (data) lead = { id: data.id, first: String(data.name ?? "").split(/\s+/)[0] ?? "", qualified: !!data.qualified, booked: !!data.demo_request_id };
  }
  const deadline = row.bonus_deadline_at && Date.parse(row.bonus_deadline_at) > Date.now() && !row.bonus_claimed_at ? row.bonus_deadline_at : null;
  const src = (searchParams?.src ?? "page").replace(/[^a-z_]/g, "").slice(0, 20) || "page";
  await recordEvent(row.id, "book_opened", { [`src_${src}`]: true });
  const hosted = (u: unknown): string | null => (typeof u === "string" && /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\//.test(u) ? u : null);
  const primary = /^#[0-9a-f]{6}$/i.test((row.colors as { primary?: string })?.primary ?? "") ? (row.colors as { primary: string }).primary : "#4A3F38";
  const phone = {
    business: row.business_name, logoUrl: row.logo_is_monogram ? null : hosted(row.logo_url), heroUrl: hosted(row.hero_url), primary,
    treatments: (row.treatments ?? []).map((t) => ({ name: t.name, image: hosted(t.image_url) })),
  };

  return (
    <>
      <MetaPixel />
      <div className={siteFontClass}>
        <div className="site s-ocean relative min-h-screen overflow-x-clip">
          {/* CP-284: still, not the video loop: one ~100 KB image, so the page is up at once. */}
          <div aria-hidden className="pointer-events-none fixed inset-0 bg-[#0B5FD6] bg-cover bg-center" style={{ backgroundImage: "url(/landing/atlas-bg-loop-poster.jpg)" }} />
          <div aria-hidden className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#06318F]/10 via-transparent to-[#06318F]/45" />
          <header className="relative z-10">
            <div className="s-wrap flex h-[52px] items-center justify-between sm:h-[68px]">
              <a href="/med-spas" className="s-focus rounded-md" aria-label="Atlas Engine for med spas">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/atlas-engine-logo.png" alt="Atlas Engine" width={1315} height={494} className="h-6 w-auto sm:h-7" />
              </a>
            </div>
          </header>
          <main className="relative z-10 pb-12 pt-1 sm:pb-16 sm:pt-6">
            <div className="s-wrap">
              <PreviewBooker slug={slug} business={row.business_name} hasEmail={!!row.contact_email} lead={lead} bonusDeadline={deadline} src={src}
                aside={<AppPhoneStill {...phone} />} />
            </div>
          </main>
          <footer className="relative z-10 pb-8 text-center text-[12.5px] text-white/70">© {new Date().getFullYear()} Atlas Engine · <a className="hover:text-white" href="/legal/privacy">Privacy</a> · <a className="hover:text-white" href="/legal/terms">Terms</a></footer>
        </div>
      </div>
    </>
  );
}
