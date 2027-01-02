import { NextResponse, type NextRequest } from "next/server";
import { menuAnswer, unknown, type AskAnswer, type AskTurn } from "@atlas/core/ask";
import { askCards, clinicFacts } from "@/lib/ask";
import { getClinic } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";

/**
 * POST /api/<clinic>/ask — CP-342 · { q, earlier } → { answer, cards, need? }.
 * Medical questions go to a person and menu questions are answered here, with no AI. Only what's left is
 * handed to the venue app (the AI key lives there) with the patient's own session, and that route checks
 * the clinic, consent and limits again. The question isn't stored. Example clinics never use the AI.
 */
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";
export const maxDuration = 60;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest, { params }: { params: { clinic: string } }) {
  const clinic = await getClinic(params.clinic).catch(() => null);
  if (!clinic) return reply({ error: "Clinic not found." }, 404);
  if (!clinic.askOn) return reply({ error: "Questions are off right now. Please call the clinic." }, 403);
  const body = (await req.json().catch(() => ({}))) as { q?: unknown; earlier?: unknown };
  const q = typeof body.q === "string" ? body.q.replace(/\s+/g, " ").trim() : "";
  if (!q) return reply({ error: "Type a question first." }, 400);
  if (q.length > 500) return reply({ error: "That's a long one. Keep it under 500 characters, or message the team." }, 400);

  const patient = await getPatient(clinic), facts = clinicFacts(clinic);
  const send = (answer: AskAnswer, need?: "signin" | "consent") => reply({ answer, cards: askCards(clinic, answer.cards, patient.isMember), ...(need ? { need } : {}) });
  const menu = menuAnswer(facts, q, { isMember: patient.isMember });
  const plain = menu?.answer ?? unknown(facts);
  if (clinic.id === "example" || menu?.sure) return send(plain);
  if (!patient.signedIn) return send(plain, menu ? undefined : "signin");

  const earlier = (Array.isArray(body.earlier) ? body.earlier : []).slice(-4).flatMap((t): AskTurn[] => {
    const x = (t ?? {}) as { q?: unknown; a?: unknown };
    return typeof x.q === "string" && typeof x.a === "string" ? [{ q: x.q.slice(0, 300), a: x.a.slice(0, 300) }] : [];
  });
  try {
    const res = await fetch(`${process.env.VENUE_APP_ORIGIN || "https://www.atlas-engine.app"}/api/medspa/ask`, {
      method: "POST", headers: { "content-type": "application/json", cookie: req.headers.get("cookie") ?? "" },
      body: JSON.stringify({ business_id: clinic.id, q, earlier }), cache: "no-store", signal: AbortSignal.timeout(45_000),
    });
    const out = (await res.json().catch(() => ({}))) as { status?: string; answer?: AskAnswer };
    if (out.status === "consent") return send(plain, "consent");
    if (out.status === "ok" && typeof out.answer?.text === "string" && Array.isArray(out.answer.cards) && Array.isArray(out.answer.actions)) return send(out.answer);
  } catch { /* the menu's answer, or a person, takes over */ }
  return send(plain);
}
