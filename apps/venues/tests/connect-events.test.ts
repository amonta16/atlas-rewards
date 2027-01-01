import test from "node:test";
import assert from "node:assert/strict";
import { inOrder, invoiceSubscription, isPaid, membershipArgs, subscriptionPeriod } from "../lib/payments/connect-events";

test("a finished checkout only counts once the money is in", () => {
  assert.equal(isPaid({ status: "complete", payment_status: "unpaid" }), false);
  assert.equal(isPaid({ status: "complete", payment_status: "paid" }), true);
});

test("invoices: old and new Stripe shapes give the same subscription and patient", () => {
  const old = { subscription: "sub_1", subscription_details: { metadata: { atlas_user_id: "u" } } };
  const now = { parent: { subscription_details: { subscription: "sub_1", metadata: { atlas_user_id: "u" } } } };
  for (const inv of [old, now]) {
    assert.equal(invoiceSubscription(inv), "sub_1");
    const a = membershipArgs({ id: "evt", type: "invoice.paid", data: { object: { ...inv, id: "in_1", amount_paid: 9900 } } }, "b");
    assert.equal(a?.p_user_id, "u");
    assert.equal(a?.p_kind, "invoice_paid");
  }
});

test("subscription period is read from the items when Stripe moved it", () => {
  assert.equal(subscriptionPeriod({ items: { data: [{ current_period_end: 86400 }] } }).end, "1970-01-02T00:00:00.000Z");
  assert.equal(subscriptionPeriod({ current_period_end: 86400 }).end, "1970-01-02T00:00:00.000Z");
});

test("membership checkout keeps the plan; a checkout that isn't ours is ignored", () => {
  const obj = { id: "cs", mode: "subscription", payment_status: "paid", subscription: "sub_1", amount_total: 9900, metadata: { atlas_user_id: "u", atlas_plan_kind: "monthly", atlas_plan_label: "Glow Club", atlas_price_cents: "9900" } };
  const a = membershipArgs({ id: "e", type: "checkout.session.completed", data: { object: obj } }, "b");
  assert.equal(a?.p_plan_label, "Glow Club");
  assert.equal(a?.p_price_cents, 9900);
  assert.equal(membershipArgs({ id: "e", type: "checkout.session.completed", data: { object: { ...obj, metadata: {} } } }, "b"), null);
});

test("the checkout is applied before its own invoice, then oldest first", () => {
  const o = inOrder([{ type: "invoice.paid", created: 1 }, { type: "customer.subscription.updated", created: 3 }, { type: "checkout.session.completed", created: 2 }]);
  assert.deepEqual(o.map((e) => e.created), [2, 1, 3]);
});
