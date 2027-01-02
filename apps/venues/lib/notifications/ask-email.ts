/**
 * CP-342 · Ask tab messages by email, next to the push.
 *   patient_message  to the clinic's managers, because a front desk computer usually has no push. A clinic
 *                    with no team logins yet: to Atlas admins (CP-343), so no patient waits unseen
 *   team_reply       to the patient, only when no push reached their phone
 * Never what was written, or the patient's name: they open the app to read it. Called wherever a
 * notification row is pushed; the Resend idempotency key keeps it to one email.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { emailFrom } from "@/lib/automations/email-template";
import { REPORTS_FROM } from "@/lib/reports/send";

type Row = { id?: string; user_id?: string; business_id?: string | null; kind?: string };
export type AskEmail = { from: string; subject: string; line: string; button: string; path: string; foot: string };

export function askEmail(kind: string | undefined, clinic: { name: string; slug: string }, atlas = false): AskEmail | null {
  if (kind === "patient_message") return { from: REPORTS_FROM, subject: `New patient message at ${clinic.name}`, line: "A patient sent your team a message in your app and is waiting for a reply.", button: "Open Messages", path: `/${clinic.slug}/desk?view=messages`, foot: atlas ? `You get this because nobody at ${clinic.name} has a login yet. Add their team and it goes to them.` : `You get this because you manage ${clinic.name} on Atlas.` };
  if (kind === "team_reply") return { from: emailFrom(clinic.name).header, subject: `${clinic.name} replied to your message`, line: `The team at ${clinic.name} answered your message. Open the app to read it.`, button: "Read the reply", path: `/${clinic.slug}/ask?team=1`, foot: `You get this because you wrote to ${clinic.name} in their app. Please reply in the app, not to this email.` };
  return null;
}

/** Who an alert about a patient's message is emailed to: a manager there, or Atlas while the clinic has no team. */
export const askEmailFor = (user: string, team: { user_id: string; role: string }[], isAtlas: boolean): "manager" | "atlas" | null =>
  team.some((t) => t.user_id === user && t.role === "business_manager") ? "manager" : isAtlas && team.length === 0 ? "atlas" : null;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export async function emailAskMessage(n: Row, pushed: number): Promise<void> {
  if ((n.kind !== "patient_message" && n.kind !== "team_reply") || !n.id || !n.user_id || !n.business_id) return;
  if (n.kind === "team_reply" && pushed > 0) return;
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  try {
    const admin = createAdminClient();
    let atlas = false;
    if (n.kind === "patient_message") {
      const [{ data: team }, { data: atlasRole }] = await Promise.all([
        admin.from("business_users").select("user_id, role").eq("business_id", n.business_id).in("role", ["business_manager", "business_staff"]),
        admin.from("business_users").select("role").eq("user_id", n.user_id).eq("role", "agency_admin").limit(1),
      ]);
      const who = askEmailFor(n.user_id, (team ?? []) as { user_id: string; role: string }[], !!atlasRole?.length);
      if (!who) return;
      atlas = who === "atlas";
    }
    const [{ data: biz }, { data: u }] = await Promise.all([
      admin.from("businesses").select("name, slug").eq("id", n.business_id).maybeSingle(),
      admin.auth.admin.getUserById(n.user_id),
    ]);
    const email = u?.user?.email, b = biz as { name?: string; slug?: string } | null;
    if (!email || email.endsWith(".local") || !b?.slug || !b.name) return;
    const m = askEmail(n.kind, { name: b.name, slug: b.slug }, atlas)!;
    const url = `${process.env.MEDSPA_APP_ORIGIN || "https://med.atlas-engine.app"}${m.path}`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#111"><p>${esc(m.line)}</p><p><a href="${esc(url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">${esc(m.button)}</a></p><p style="color:#666;font-size:13px">${esc(m.foot)}</p></div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `ask-${n.id}` },
      body: JSON.stringify({ from: m.from, to: [email], subject: m.subject, html, text: `${m.line}\n\n${m.button}: ${url}\n\n${m.foot}` }),
    });
    if (!r.ok) console.error("[ask-email] resend failed", r.status);
  } catch (e) {
    console.error("[ask-email]", (e as Error)?.message);
  }
}
