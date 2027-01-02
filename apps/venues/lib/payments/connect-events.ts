/**
 * lib/payments/connect-events.ts · CP-341 · what a connected-account Stripe
 * event does to our database. One implementation, two callers:
 *   · /api/stripe/connect/webhook  (Stripe pushes the event)
 *   · /api/stripe/connect/sync     (we ask Stripe for recent events)
 * Both are safe to run on the same event: shop orders only move out of
 * pending/reserved, and apply_membership_event() is idempotent on event id.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { stripe, ts } from "@/lib/payments/stripe";
import { businessForStripeAccount, syncStripeAccount } from "@/lib/payments/accounts";

const idOf = (v: any): string | null => (typeof v === "string" ? v : v?.id ?? null);

/** Newer Stripe API versions moved the subscription under `parent`. */
export const invoiceSubscription = (inv: any): string | null =>
  idOf(inv?.subscription) ?? idOf(inv?.parent?.subscription_details?.subscription);

const invoiceMetadata = (inv: any): Record<string, string> =>
  inv?.subscription_details?.metadata ?? inv?.parent?.subscription_details?.metadata ?? {};

/** …and the billing period from the subscription to its items. */
export const subscriptionPeriod = (sub: any) => ({
  start: ts(sub?.current_period_start ?? sub?.items?.data?.[0]?.current_period_start),
  end: ts(sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end),
});

/** "complete" alone isn't money: bank debits complete first and clear days later. */
export const isPaid = (session: any) => session?.payment_status === "paid" || session?.payment_status === "no_payment_required";

/** The apply_membership_event() arguments for an event, or null when there is nothing to do. */
export function membershipArgs(event: any, businessId: string): Record<string, unknown> | null {
  const obj = event.data?.object ?? {};
  const md = obj.metadata ?? {};
  const base = {
    p_provider: "stripe",
    p_event_id: event.id as string,
    p_business_id: businessId,
    p_user_id: (md.atlas_user_id as string | undefined) ?? null,
    p_customer_id: idOf(obj.customer),
  };
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // Not one of our checkouts (the clinic sells elsewhere on the same Stripe account).
      if (!isPaid(obj) || !md.atlas_user_id) return null;
      const kind = md.atlas_plan_kind === "pass" ? "pass" : obj.mode === "subscription" ? "monthly" : "pass";
      return {
        ...base,
        p_kind: "checkout_completed",
        p_subscription_id: idOf(obj.subscription),
        p_checkout_id: obj.id,
        p_plan_kind: kind,
        p_plan_label: md.atlas_plan_label ?? (kind === "monthly" ? "Monthly" : null),
        p_pass_months: md.atlas_pass_months ? parseInt(md.atlas_pass_months, 10) : null,
        p_price_cents: md.atlas_price_cents ? parseInt(md.atlas_price_cents, 10) : (obj.amount_total ?? null),
        p_sub_status: "active",
        p_payment_amount: obj.amount_total ?? null,
        p_payment_id: kind === "pass" ? idOf(obj.payment_intent) : null,
      };
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const subId = invoiceSubscription(obj);
      if (!subId) return null;
      const common = { ...base, p_user_id: invoiceMetadata(obj).atlas_user_id ?? base.p_user_id, p_subscription_id: subId, p_payment_id: obj.id };
      if (event.type === "invoice.payment_failed") {
        return { ...common, p_kind: "invoice_failed", p_sub_status: "past_due", p_payment_amount: obj.amount_due ?? null, p_failure_reason: obj.last_finalization_error?.message ?? "payment failed" };
      }
      const line = obj.lines?.data?.[0];
      return {
        ...common, p_kind: "invoice_paid", p_period_start: ts(line?.period?.start), p_period_end: ts(line?.period?.end),
        p_sub_status: "active", p_payment_amount: obj.amount_paid ?? null, p_receipt_url: obj.hosted_invoice_url ?? null,
      };
    }
    case "customer.subscription.updated": {
      const p = subscriptionPeriod(obj);
      return { ...base, p_kind: "subscription_updated", p_subscription_id: obj.id, p_period_start: p.start, p_period_end: p.end, p_cancel_at_period_end: !!obj.cancel_at_period_end, p_sub_status: obj.status };
    }
    case "customer.subscription.deleted":
      return { ...base, p_kind: "subscription_deleted", p_subscription_id: obj.id, p_period_end: subscriptionPeriod(obj).end, p_sub_status: "canceled" };
    default:
      return null;
  }
}

/** Apply one event. Throws when our database refused it, so the caller can retry. */
export async function applyConnectEvent(event: any, account: string, knownBusinessId?: string): Promise<string> {
  const admin = createAdminClient();
  const obj = event.data?.object ?? {};
  const businessId = knownBusinessId ?? await businessForStripeAccount(account);

  if (event.type === "account.updated") {
    const id = businessId ?? obj?.metadata?.atlas_business_id ?? null;
    if (id) await syncStripeAccount(id, account, obj);
    return "account";
  }
  if (!businessId) return "unknown account";

  // CP-190: med spa Shop orders. They must never fall through to memberships.
  const md = obj.metadata ?? {};
  if (md.atlas_kind === "shop") {
    if (!md.atlas_order_id) return "shop";
    const orders = () => admin.from("medspa_shop_orders");
    if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && isPaid(obj)) {
      const { error } = await orders()
        .update({ status: "paid", paid_at: new Date().toISOString(), stripe_payment_intent: idOf(obj.payment_intent) })
        .eq("id", md.atlas_order_id).eq("business_id", businessId).in("status", ["pending", "reserved"]);
      if (error) throw new Error(error.message);
    } else if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
      const { error } = await orders().update({ status: "cancelled" })
        .eq("id", md.atlas_order_id).eq("business_id", businessId).eq("status", "pending");
      if (error) throw new Error(error.message);
    }
    return "shop";
  }

  const args = membershipArgs(event, businessId);
  if (!args) return "ignored";
  const { data, error } = await admin.rpc("apply_membership_event", args);
  if (error) throw new Error(error.message);
  return String(data ?? "ok");
}

export const SYNC_TYPES = [
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired",
  "invoice.paid", "invoice.payment_failed", "customer.subscription.updated", "customer.subscription.deleted",
];

/** Oldest first; a checkout goes before the invoice/subscription events of the same purchase. */
export function inOrder(events: any[]): any[] {
  const first = (e: any) => (e.type.startsWith("checkout.session.") ? 0 : 1);
  return [...events].sort((a, b) => first(a) - first(b) || a.created - b.created);
}

/** Ask Stripe what happened on this account lately and apply it. */
export async function syncAccountEvents(account: string, businessId: string, lookbackSec: number): Promise<{ seen: number; failed: number }> {
  const since = Math.floor(Date.now() / 1000) - lookbackSec;
  const events: any[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await stripe<{ data: any[]; has_more: boolean }>("GET", "/events",
      { types: SYNC_TYPES, created: { gte: since }, limit: 100, starting_after: after }, { account });
    events.push(...r.data);
    if (!r.has_more || !r.data.length) break;
    after = r.data[r.data.length - 1].id;
  }
  let failed = 0;
  for (const e of inOrder(events)) {
    try { await applyConnectEvent(e, account, businessId); }
    catch (err) { failed++; console.error("[connect sync]", e.type, e.id, (err as Error)?.message); }
  }
  return { seen: events.length, failed };
}
