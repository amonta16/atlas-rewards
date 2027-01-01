/**
 * lib/ask.ts — CP-342 · The AI half of the med spa app's Ask tab.
 *
 * The med spa app answers medical questions ("message the team") and plain menu questions by itself.
 * Only what's left comes here. The model gets the clinic's public menu and the question with contact
 * details taken out, never who is asking, and nothing is stored. checkAi() then decides what a patient
 * may see. lib/ask-rules.ts is a byte-identical copy of packages/core/src/ask.ts (tests/ask.test.ts
 * checks it): change that one, then `cp packages/core/src/ask.ts apps/venues/lib/ask-rules.ts`.
 */
import { z } from "zod";
import { ASK_SYSTEM, askFacts, askPrompt, checkAi, menuText, triage, unknown, type AskAnswer, type AskFacts, type AskTurn } from "./ask-rules";
import type { Used } from "./atlas-write";

const Schema = z.object({
  kind: z.enum(["answer", "unknown", "person"]).describe("answer: the menu answers it. unknown: the menu doesn't say. person: it's about the patient's own body, health or appointment"),
  text: z.string().describe("The answer in one to three short sentences. Empty unless kind is answer"),
  items: z.array(z.string()).describe("Keys of up to 3 menu items the answer mentions, exactly as written in the menu"),
});
export type AskModel = (system: string, user: string, onUsed?: (u: Used) => void) => Promise<unknown>;

/** What the businesses row holds, read with the service role so a patient can't change what the AI is told. */
export type AskBusiness = { name: string; contact_info: unknown; welcome_message: string | null; medspa_config: unknown; point_rules: unknown };
export function factsFrom(b: AskBusiness): AskFacts {
  const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const cfg = obj(b.medspa_config), contact = obj(b.contact_info), booking = obj(cfg.booking), shop = obj(cfg.shop), rules = obj(b.point_rules);
  const phone = str(booking.phone) ?? str(contact.phone), method = booking.method;
  const online = !!str(booking.default_url);
  return askFacts({
    name: b.name, phone: str(contact.phone) ?? phone, address: str(contact.address), about: b.welcome_message,
    booking: online && (!method || method === "online") ? "online" : method === "text" || method === "whatsapp" || (!method && booking.text) ? "text" : phone ? "call" : null,
    payLater: str(cfg.cherry_url) ? "Cherry" : null, visitPoints: Number(rules.visit ?? 0) || 0, pointsPerDollar: Number(rules.purchase_per_dollar ?? 1) || 0,
    treatments: cfg.treatments, shopItems: shop.enabled === false ? [] : shop.items, plans: cfg.memberships,
  });
}

const askClaude: AskModel = async (system, user, onUsed) => {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { zodOutputFormat } = await import("@anthropic-ai/sdk/helpers/zod");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 30_000, maxRetries: 1 });
  const model = process.env.ASK_MODEL || "claude-opus-5-6";
  const res = await client.messages.parse({
    model, max_tokens: 2_000, system,
    output_config: { effort: "low", format: zodOutputFormat(Schema) },
    messages: [{ role: "user", content: user }],
  });
  onUsed?.({ model, input: res.usage.input_tokens + (res.usage.cache_creation_input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0), output: res.usage.output_tokens });
  // A question the model declines goes to the clinic's team, not to another model.
  return res.stop_reason === "end_turn" ? res.parsed_output ?? null : null;
};

/** One answer. Medical and personal questions never reach the model, whoever calls this. */
export async function answerAsk(f: AskFacts, q: string, earlier: AskTurn[], model: AskModel = askClaude, onUsed?: (u: Used) => void): Promise<AskAnswer> {
  if (triage(q)) return checkAi(f, { kind: "person" });
  const raw = await model(ASK_SYSTEM, `<menu>\n${menuText(f)}\n</menu>\n\n${askPrompt(q, earlier)}`, onUsed);
  return raw ? checkAi(f, raw) : unknown(f);
}
