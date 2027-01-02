/**
 * Card payments for a clinic (server only).
 *
 * Every clinic is a Stripe Connect account (CP-149): Atlas holds only its
 * acct_… id, charges run on the clinic's account, and the money goes to the
 * clinic. Clinics connect Stripe from the manager portal (Billing → Connect
 * Stripe). The venue app holds the Stripe key: checkouts go through its
 * /api/medspa-payments, and its /api/stripe/connect/sync marks orders and
 * members as paid, for both apps (CP-341).
 */
import { liveStripeAccount } from "@atlas/core/payments/accounts";
import { paymentsConfigured, paymentsRelay } from "@atlas/core/payments/stripe";
import type { Clinic } from "./clinic";

/** The clinic's connected Stripe account, or null when card checkout isn't live. */
export async function clinicStripeAccount(clinic: Clinic): Promise<string | null> {
  if (clinic.isExample || !paymentsConfigured()) return null;
  try { return await liveStripeAccount(clinic.id); } catch { return null; }
}

/** Show "Subscribe" as a real checkout? (The demo clinic fakes a successful one.) */
export async function clinicTakesCards(clinic: Clinic): Promise<boolean> {
  if (clinic.isExample && clinic.id === "example") return true;
  return !!(await clinicStripeAccount(clinic));
}

/** Can the Shop take cards here? Needs pay_mode "stripe" AND a live connected account. Otherwise items are reserved and paid at the desk. */
export async function shopTakesCards(clinic: Clinic): Promise<boolean> {
  if (clinic.isExample && clinic.id === "example") return true;
  if (clinic.cfg.shop.pay_mode !== "stripe") return false;
  return !!(await clinicStripeAccount(clinic));
}

/** The patient just came back from Stripe: apply the payment now instead of waiting for the next minute's sync. Never throws. */
export async function confirmPayments(clinic: Clinic): Promise<void> {
  try {
    const account = await clinicStripeAccount(clinic);
    if (account) await paymentsRelay({ action: "sync", account });
  } catch (e) { console.error("[payments] confirm failed", (e as Error)?.message); }
}
