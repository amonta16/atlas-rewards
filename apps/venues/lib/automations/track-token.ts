/**
 * lib/automations/track-token.ts — CP-286 · signed open / click tracking for automated emails.
 *
 *   open pixel   <root>/api/email/o/<outbox id>?s=<sig(id)>
 *   click        <root>/api/email/c/<outbox id>?u=<destination>&s=<sig(id|destination)>
 *
 * The signature (HMAC-SHA256, same secret as the unsubscribe tokens) means nobody can mark someone else's
 * email opened, and the click route can only send people to the URL that was in the email: it is never an
 * open redirect. SERVER ONLY.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { businessUrl } from "@/lib/utils";

function secret(): string {
  const s = process.env.EMAIL_UNSUB_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("No EMAIL_UNSUB_SECRET / SUPABASE_SERVICE_ROLE_KEY configured for email tracking");
  return s;
}
const sign = (msg: string) => createHmac("sha256", secret()).update(`track:${msg}`).digest("base64url").slice(0, 22);

export function verifyTrack(msg: string, sig: string | null | undefined): boolean {
  if (!sig) return false;
  const a = Buffer.from(sign(msg)), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Only our own app and sites, plus tel:/mailto:. Anything else is never wrapped or redirected to. */
export function trackableUrl(u: string, rootDomain: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const h = url.hostname.toLowerCase(), r = rootDomain.toLowerCase().split(":")[0];
    return h === r || h.endsWith(`.${r}`);
  } catch { return false; }
}

/**
 * Adds the open pixel and routes every in-app link through the click counter.
 * Leaves unsubscribe, tel:, mailto:, font and image URLs alone.
 */
export function addTracking(html: string, outboxId: string, rootDomain: string): string {
  const base = (path: string) => businessUrl(rootDomain, { path });
  const wrapped = html.replace(/<a\s([^>]*?)href="([^"]+)"/g, (whole, pre: string, href: string) => {
    const dest = href.replace(/&amp;/g, "&");
    if (!trackableUrl(dest, rootDomain) || /\/api\/email\/unsubscribe/.test(dest)) return whole;
    const t = base(`/api/email/c/${outboxId}?u=${encodeURIComponent(dest)}&s=${sign(`${outboxId}|${dest}`)}`);
    return `<a ${pre}href="${t.replace(/&/g, "&amp;")}"`;
  });
  const pixel = `<img src="${base(`/api/email/o/${outboxId}?s=${sign(outboxId)}`).replace(/&/g, "&amp;")}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0">`;
  return wrapped.includes("</body>") ? wrapped.replace("</body>", `${pixel}</body>`) : wrapped + pixel;
}
