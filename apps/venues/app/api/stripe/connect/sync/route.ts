import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireMachineSecret } from "@/lib/api-auth";
import { syncStripeAccount } from "@/lib/payments/accounts";
import { syncAccountEvents } from "@/lib/payments/connect-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/stripe/connect/sync · CP-341 · every minute (vercel.json)
 *
 * Card payments used to depend on a Connect webhook secret that was never set,
 * so a patient could have paid without the order being marked. This reads the
 * same events straight from Stripe with the platform key. Once an hour it looks
 * back three days, so an outage heals itself. Accounts still being set up are
 * re-checked every 10 minutes, so checkout turns on when Stripe approves them.
 */
export async function GET(req: NextRequest) {
  const gate = requireMachineSecret(req);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ ok: true, skipped: "no stripe key" });

  const { data, error } = await createAdminClient().from("business_payment_accounts")
    .select("business_id, provider_account_id, charges_enabled, last_synced_at")
    .eq("provider", "stripe").is("disconnected_at", null).not("provider_account_id", "is", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = (data ?? []) as { business_id: string; provider_account_id: string; charges_enabled: boolean; last_synced_at: string | null }[];
  const lookback = new Date().getUTCMinutes() === 7 ? 3 * 86400 : 2 * 3600;
  const out = { accounts: rows.length, live: 0, events: 0, failed: 0 };

  const one = async (r: (typeof rows)[number]) => {
    try {
      const age = r.last_synced_at ? Date.now() - Date.parse(r.last_synced_at) : Infinity;
      let live = r.charges_enabled;
      if (age > (live ? 60 : 10) * 60_000) live = !!(await syncStripeAccount(r.business_id, r.provider_account_id)).charges_enabled;
      if (!live && !r.charges_enabled) return;
      out.live++;
      const s = await syncAccountEvents(r.provider_account_id, r.business_id, lookback);
      out.events += s.seen; out.failed += s.failed;
    } catch (e) {
      out.failed++;
      console.error("[connect sync]", r.business_id, (e as Error)?.message);
    }
  };
  for (let i = 0; i < rows.length; i += 5) await Promise.all(rows.slice(i, i + 5).map(one));
  return NextResponse.json({ ok: true, ...out });
}
