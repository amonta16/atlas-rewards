import { NextResponse } from "next/server";
import { answerAsk, factsFrom, type AskBusiness } from "@/lib/ask";
import type { AskTurn } from "@/lib/ask-rules";
import { costCents, type Used } from "@/lib/atlas-write";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServer } from "@/lib/supabase/server";

/**
 * POST /api/medspa/ask — CP-342 · { business_id, q, earlier } → { status, answer? }.
 * The med spa app calls this with the patient's own session. ask_take() checks, in the database, that they
 * are this clinic's patient, Ask is on, they agreed to the AI notice, and the clinic's monthly cost and the
 * patient's daily limit aren't used up. The question and answer are never stored or logged.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;

const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const server = createServer();
  const { data: { user } } = await server.auth.getUser();
  if (!user) return reply(401, { status: "signin" });

  const b = (await req.json().catch(() => ({}))) as { business_id?: unknown; q?: unknown; earlier?: unknown };
  const id = typeof b.business_id === "string" && /^[0-9a-f-]{36}$/i.test(b.business_id) ? b.business_id : null;
  const q = typeof b.q === "string" ? b.q.trim() : "";
  if (!id || !q || q.length > 500) return reply(400, { status: "bad" });
  const earlier = (Array.isArray(b.earlier) ? b.earlier : []).slice(-4).flatMap((t): AskTurn[] => {
    const x = (t ?? {}) as { q?: unknown; a?: unknown };
    return typeof x.q === "string" && typeof x.a === "string" ? [{ q: x.q.slice(0, 300), a: x.a.slice(0, 300) }] : [];
  });
  if (!process.env.ANTHROPIC_API_KEY) return reply(503, { status: "unavailable" });

  const admin = createAdminClient();
  const { data: biz } = await admin.from("businesses").select("name, contact_info, welcome_message, medspa_config, point_rules, layout_preset").eq("id", id).maybeSingle();
  if (!biz || biz.layout_preset !== "medspa") return reply(404, { status: "bad" });
  const { data: gate, error } = await server.rpc("ask_take", { p_business_id: id });
  if (error) { console.error("[ask] gate failed", error.message); return reply(503, { status: "unavailable" }); }
  if (gate !== "ok") return reply(200, { status: gate });

  let used: Used | null = null;
  try {
    return reply(200, { status: "ok", answer: await answerAsk(factsFrom(biz as AskBusiness), q, earlier, undefined, (u) => { used = u; }) });
  } catch (e) {
    console.error("[ask] failed", (e as Error)?.name, (e as { status?: number })?.status ?? ""); // never the question
    return reply(502, { status: "unavailable" });
  } finally {
    if (used) {
      const { error: saved } = await admin.rpc("ask_usage_add", { p_business_id: id, p_cents: costCents(used) });
      if (saved) console.warn("[ask] usage not saved", saved.message);
    }
  }
}
