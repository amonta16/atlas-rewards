import { NextRequest, NextResponse } from "next/server";
import { verifyStripeSignature } from "@/lib/payments/stripe";
import { applyConnectEvent } from "@/lib/payments/connect-events";

export const dynamic = "force-dynamic";

/**
 * POST /api/stripe/connect/webhook — CP-149 · THE ONE webhook for every business
 *
 * Stripe dashboard (Atlas platform account) → Developers → Webhooks →
 *   Add endpoint → URL: https://www.atlas-engine.app/api/stripe/connect/webhook
 *   → "Listen to events on Connected accounts"  ← important
 *   → events:  checkout.session.completed
 *              invoice.paid
 *              invoice.payment_failed
 *              customer.subscription.updated
 *              customer.subscription.deleted
 *              account.updated
 *              checkout.session.async_payment_succeeded / _failed, .expired
 *   → copy the signing secret into STRIPE_CONNECT_WEBHOOK_SECRET.
 *
 * CP-341: this endpoint is optional. Without it, /api/stripe/connect/sync (a
 * cron) reads the same events from Stripe every minute. The event logic is
 * shared: lib/payments/connect-events.ts.
 *
 * Every event carries `event.account` (the connected acct_…), which maps to
 * a business via business_payment_accounts. The route verifies the
 * signature, normalises the object, and hands ONE call to the
 * apply_membership_event() state machine, which is idempotent on
 * (provider, event.id). Nothing here trusts the payload for money: prices
 * and plans were stamped into metadata by OUR checkout route.
 *
 * Returns 200 for anything we understood or chose to ignore (so Stripe
 * doesn't retry forever), 401 for a bad signature, 500 only on our own
 * failure (Stripe then retries with backoff — which is what we want).
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET ?? "";
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let event: any;
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: "invalid json" }, { status: 400 }); }

  const account: string | undefined = event.account;
  if (!account) return NextResponse.json({ ok: true, ignored: "platform event" });

  try {
    return NextResponse.json({ ok: true, outcome: await applyConnectEvent(event, account) });
  } catch (e: any) {
    console.error("connect webhook error:", e?.message, event?.type, event?.id);
    return NextResponse.json({ error: "handler error" }, { status: 500 });
  }
}
