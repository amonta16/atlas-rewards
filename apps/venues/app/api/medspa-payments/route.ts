import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeEqual } from "@/lib/api-auth";
import { stripe, StripeError } from "@/lib/payments/stripe";
import { syncAccountEvents } from "@/lib/payments/connect-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/medspa-payments · CP-341 · server to server only
 *
 * The med spa app has no Stripe key of its own. It asks this app, which holds
 * the platform key, to make the three calls it needs. Deliberately narrow:
 *   · only the paths below, never an arbitrary Stripe call
 *   · only for a connected account we know and that can take charges
 * Auth: x-medspa-push-secret, the secret the two apps already share for pushes.
 * Fails closed when it isn't configured.
 */
const PATHS = new Set(["/checkout/sessions", "/billing_portal/sessions"]);

export async function POST(req: NextRequest) {
  const want = (process.env.MEDSPA_PUSH_SECRET ?? "").trim();
  const got = req.headers.get("x-medspa-push-secret") ?? "";
  if (!want || !safeEqual(got, want)) return NextResponse.json({ error: { message: "unauthorized" } }, { status: 401 });

  const b = (await req.json().catch(() => ({}))) as {
    action?: string; account?: string; path?: string; params?: Record<string, unknown>; idempotencyKey?: string;
  };
  const { data } = await createAdminClient().from("business_payment_accounts").select("business_id")
    .eq("provider", "stripe").eq("provider_account_id", String(b.account ?? "")).eq("charges_enabled", true)
    .is("disconnected_at", null).maybeSingle();
  const businessId = (data as { business_id?: string } | null)?.business_id;
  if (!businessId || !b.account) return NextResponse.json({ error: { message: "This clinic can't take cards yet." } }, { status: 409 });

  try {
    if (b.action === "sync") return NextResponse.json(await syncAccountEvents(b.account, businessId, 3600));
    if (b.action !== "call" || !b.path || !PATHS.has(b.path)) return NextResponse.json({ error: { message: "not allowed" } }, { status: 400 });
    return NextResponse.json(await stripe("POST", b.path, b.params ?? {}, { account: b.account, idempotencyKey: b.idempotencyKey }));
  } catch (e) {
    const s = e instanceof StripeError ? e : null;
    console.error("[medspa-payments]", (e as Error)?.message);
    return NextResponse.json({ error: { message: s?.message ?? "Stripe error", code: s?.code, type: s?.type } }, { status: s?.status ?? 502 });
  }
}
