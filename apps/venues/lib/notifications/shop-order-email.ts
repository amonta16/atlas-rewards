/**
 * CP-341: a new Shop order also emails the clinic's managers, because a front
 * desk computer usually has no push notifications. Called wherever a
 * notification row is pushed; the Resend idempotency key keeps it to one email.
 * No patient name or item in the email: they open the desk to see it.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { REPORTS_FROM } from "@/lib/reports/send";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export async function emailShopOrder(n: { id?: string; user_id?: string; business_id?: string | null; kind?: string; title?: string; body?: string | null }): Promise<void> {
  if (n.kind !== "shop_order" || !n.id || !n.user_id || !n.business_id) return;
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  try {
    const admin = createAdminClient();
    const { data: role } = await admin.from("business_users").select("role").eq("user_id", n.user_id).eq("business_id", n.business_id).eq("role", "business_manager").maybeSingle();
    if (!role) return;
    const [{ data: biz }, { data: u }] = await Promise.all([
      admin.from("businesses").select("name, slug").eq("id", n.business_id).maybeSingle(),
      admin.auth.admin.getUserById(n.user_id),
    ]);
    const email = u?.user?.email;
    const b = biz as { name?: string; slug?: string } | null;
    if (!email || email.endsWith(".local") || !b?.slug) return;
    const url = `${process.env.MEDSPA_APP_ORIGIN || "https://med.atlas-engine.app"}/${b.slug}/desk?view=orders`;
    const text = `${n.title}\n${n.body ?? ""}\n\nOpen Shop orders: ${url}`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#111"><p><b>${esc(n.title ?? "New shop order")}</b></p><p>${esc(n.body ?? "")}</p><p><a href="${esc(url)}">Open Shop orders</a></p><p style="color:#666;font-size:13px">You get this because you manage ${esc(b.name ?? "this clinic")} on Atlas.</p></div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `shop-order-${n.id}` },
      body: JSON.stringify({ from: REPORTS_FROM, to: [email], subject: `${n.title ?? "New shop order"} at ${b.name ?? "your clinic"}`, html, text }),
    });
    if (!r.ok) console.error("[shop-order-email] resend failed", r.status);
  } catch (e) {
    console.error("[shop-order-email]", (e as Error)?.message);
  }
}
