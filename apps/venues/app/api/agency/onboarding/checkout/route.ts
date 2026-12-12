import { NextResponse } from "next/server";
import { stripe, StripeError } from "@/lib/payments/stripe";
import { EMAIL_RE, clean } from "@/lib/landing/notify";
import { onboardingStaff } from "@/lib/onboarding-server";

/**
 * POST /api/agency/onboarding/checkout — CP-295
 * A Stripe Checkout link for ONE clinic's Atlas plan, made on the sales call. The clinic's id
 * rides on the subscription (metadata.atlas_business_id), so /api/stripe/webhook records it in
 * agency_billing_subscriptions → the clinic joins the hub and "Payment received" ticks itself.
 * A plain Stripe Payment Link can't do that (it doesn't know which clinic paid).
 *
 * Env: ONBOARDING_STRIPE_PRICE = the price id of the plan (Stripe → Product catalog → the
 * product → ⋯ on the price → Copy price ID). Platform account (STRIPE_SECRET_KEY), not Connect.
 * Body: { business_id, email? }  →  { url } (valid 24 hours)
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const staff = await onboardingStaff();
  if (!staff) return NextResponse.json({ error: "Atlas team only." }, { status: 403 });
  const price = process.env.ONBOARDING_STRIPE_PRICE;
  if (!price) return NextResponse.json({ error: "Add ONBOARDING_STRIPE_PRICE (the plan's price id) in Vercel first." }, { status: 400 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const businessId = clean(b.business_id, 40);
  const email = clean(b.email, 200).toLowerCase();
  if (!/^[0-9a-f-]{36}$/i.test(businessId)) return NextResponse.json({ error: "Pick a clinic." }, { status: 400 });

  const { data: biz } = await staff.supabase.from("businesses").select("name, slug").eq("id", businessId).maybeSingle();
  if (!biz) return NextResponse.json({ error: "Clinic not found." }, { status: 404 });
  const { name, slug } = biz as { name: string; slug: string };
  const meta = { atlas_business_id: businessId, atlas_business_slug: slug, atlas_type: "plan" };
  const origin = new URL(req.url).origin;

  try {
    const s = await stripe<{ url: string; expires_at: number }>("POST", "/checkout/sessions", {
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      client_reference_id: businessId,
      customer_email: EMAIL_RE.test(email) ? email : undefined,
      metadata: meta,
      subscription_data: { metadata: meta, description: `Atlas for ${name}` },
      allow_promotion_codes: true,
      success_url: `${origin}/medspa/welcome?clinic=${encodeURIComponent(name)}`,
      cancel_url: `${origin}/med-spas`,
    });
    return NextResponse.json({ url: s.url, expires_at: s.expires_at });
  } catch (e) {
    const msg = e instanceof StripeError ? e.message : "Stripe didn't make the link.";
    console.error("[onboarding] checkout failed", e);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
