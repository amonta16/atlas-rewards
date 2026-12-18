import { NextResponse } from "next/server";
import { recordEvent } from "@/lib/preview/events";
import { waitUntil } from "@vercel/functions";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { clean, EMAIL_RE, notifyLead } from "@/lib/landing/notify";
import { sendCapiEvent, requestIp, shareBlocked } from "@/lib/landing/meta-capi";
import { newEventId } from "@/lib/landing/funnel-sign";
import { checkAreaAt, lookupZip } from "@/lib/landing/territory";
import { postGhlLead } from "@/lib/preview/ghl";
import { sendWelcomeEmail } from "@/lib/preview/email";
import { e164 } from "@/lib/preview/sms";
import { deskUrl, getPreviewBySlug, isExpired, medspaOrigin, previewDb, previewUrl, SLUG_RE } from "@/lib/preview/store";

/**
 * POST /api/preview/unlock — the lead.
 *
 * CP-317: asked on the funnel itself (/medspa/app), the moment the build hits 100%: "Done! Where
 * should we send {spa}'s app?" Email + mobile (both required) and the two optional SMS boxes,
 * then their app opens. Same origin. (Before: an email pop-up on the app page, removed in CP-316.)
 *
 * Body { slug, email, phone, sms_consent?, sms_marketing_consent?, zip?, hp } → { ok, event_id, area_open, desk_url }
 *
 * This is the lead now (it replaces /api/preview/contact in the funnel):
 *   · saved on the preview row (contact_email, contact_at, area_zip; area re-checked if the zip changed);
 *   · Meta "Lead" via the Conversions API (hashed email + zip), deduped by event_id;
 *   · GHL webhook (event "app_preview_contact", same as before, so existing automations keep firing);
 *   · an email to Andrew; the owner gets the welcome email with their front desk link (first unlock only).
 * The follow-up emails (Admin → Lead funnel) start from contact_at, as before.
 * Cross-origin from the med spa app only (CORS locked to that origin), rate limited.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;

const ZIP_RE = /^\d{5}$/;

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = medspaOrigin();
  return origin === allowed
    ? { "Access-Control-Allow-Origin": allowed, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600", Vary: "Origin" }
    : { Vary: "Origin" };
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req: Request) {
  const h = cors(req);
  const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { ...h, "Cache-Control": "no-store" } });
  const rl = await rateLimit(clientKey(req, "pv-unlock"), 6, 600);
  if (!rl.ok) return reply(429, { error: "Too many tries. Please wait a few minutes." });

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, { error: "Invalid request." }); }
  if (b.hp) return reply(200, { ok: true });

  const slug = typeof b.slug === "string" ? b.slug.toLowerCase() : "";
  if (!SLUG_RE.test(slug)) return reply(404, { error: "Preview not found." });
  const email = clean(b.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return reply(400, { error: "Please enter a valid email." });
  const phone = e164(clean(b.phone, 40));
  if (!phone) return reply(400, { error: "Please enter a US mobile number." });
  // Two separate, optional SMS consents (informational vs marketing), as on the booking page.
  const smsInfo = b.sms_consent === true;
  const smsMarketing = b.sms_marketing_consent === true;
  // CP-281: the unlock asks for email only. A zip is still accepted from older pages (cached tabs).
  const sentZip = clean(b.zip, 10).replace(/\D/g, "").slice(0, 5);
  if (sentZip && !ZIP_RE.test(sentZip)) return reply(400, { error: "Please enter your 5-digit zip code." });

  const row = await getPreviewBySlug(slug).catch(() => null);
  if (!row || isExpired(row) || (row.status !== "ready" && row.status !== "claimed")) return reply(404, { error: "This preview has expired. Please build a new one." });

  const zip = sentZip || row.area_zip || "";
  // A corrected zip moves the territory check to that zip (one med spa per area).
  let areaOpen = row.area_open;
  if (zip && zip !== row.area_zip) {
    const z = lookupZip(zip);
    if (!z) return reply(400, { error: "We don't recognize that zip code. Please check it." });
    try {
      const a = await checkAreaAt({ lat: z.lat, lng: z.lng, zip });
      areaOpen = a.ok ? a.open : row.area_open;
    } catch (e) { console.error("[preview] unlock area check failed", e); }
  }

  const now = new Date().toISOString();
  const first = !row.contact_at;
  const { error } = await previewDb().from("app_previews")
    .update({
      contact_email: email, contact_phone: phone, area_zip: zip || null, area_open: areaOpen, ...(first ? { contact_at: now } : {}),
      ...(smsInfo ? { contact_consent_at: now } : {}), ...(smsMarketing ? { contact_marketing_consent_at: now } : {}),
    })
    .eq("id", row.id);
  if (error) {
    console.error("[preview] unlock save failed", error.message);
    return reply(500, { error: "We couldn't save that. Please try again." });
  }

  const eventId = newEventId("pvlead");
  const url = previewUrl(row.slug);
  waitUntil(Promise.allSettled([
    sendCapiEvent({
      optedOut: shareBlocked(req),
      name: "Lead",
      eventId,
      sourceUrl: url,
      user: { email, phone, ip: requestIp(req), userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300), fbp: row.fbp, fbc: row.fbc, externalId: row.slug },
      customData: { content_name: "app_preview", content_category: "medspa" },
    }),
    postGhlLead({
      event: "app_preview_contact",
      business_name: row.business_name, business_phone: row.phone, website: row.website, address: row.address,
      slug: row.slug, preview_url: url, contact_email: email, contact_phone: phone, zip: zip || null,
      area_open: areaOpen, source: row.source,
      utm_source: row.utm_source, utm_medium: row.utm_medium, utm_campaign: row.utm_campaign, utm_content: row.utm_content, utm_term: row.utm_term,
    }),
    notifyLead(`New app preview lead: ${row.business_name}`, [
      ["Email", email],
      ["Mobile", phone],
      ["Texts OK", [smsInfo && "updates", smsMarketing && "marketing"].filter(Boolean).join(" + ") || "no"],
      ["Zip", !zip ? null : zip === row.area_zip ? zip : `${zip} (corrected from ${row.area_zip ?? "none"})`],
      ["Practice", row.business_name],
      ["Website", row.website],
      ["Business phone", row.phone],
      ["Area", areaOpen == null ? null : areaOpen ? "open" : "TAKEN (waitlist)"],
      ["Preview", url],
      ["Ad", [row.utm_campaign, row.utm_content].filter(Boolean).join(" / ") || null],
    ]),
    // Their front desk link, once. A second unlock (another device) only updates the email.
    first ? sendWelcomeEmail(row.slug) : Promise.resolve(false),
  ]));

  await recordEvent(row.id, "gate_submitted", { zip_corrected: !!zip && zip !== row.area_zip });
  return reply(200, { ok: true, event_id: eventId, area_open: areaOpen, desk_url: deskUrl(row.slug) });
}
