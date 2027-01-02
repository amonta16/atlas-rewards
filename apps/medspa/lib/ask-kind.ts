/** CP-344 · Which small picture ends a starter question. First match wins; anything else gets a chat bubble. */
export type AskKind = "price" | "time" | "event" | "member" | "gift" | "place" | "points" | "sun" | "drop" | "chat";
const KINDS: [RegExp, AskKind][] = [
  [/gift/i, "gift"],
  [/member|club/i, "member"],
  [/\bpoints?\b|reward|refer/i, "points"],
  [/how much|price|pricing|cost|\bfees?\b|\$|financ|\bpay\b|payment|monthly/i, "price"],
  [/opening|availab|appointment|\bbook|schedul|this week|next week|today|tomorrow|weekend|how long|how soon|\bhours\b|\bopen\b|when /i, "time"],
  [/wedding|bridal|bride|\bevent|party|prom\b|big day|photo ?shoot|vacation/i, "event"],
  [/where|address|location|located|parking|directions/i, "place"],
  [/spots?\b|pigment|\bsun\b|sun ?damage|sunscreen|\bspf\b|uneven|\btone\b|freckle/i, "sun"],
  [/glow|facial|hydra|\bdry\b|acne|breakout|pores?\b|skin|wrinkle|fine lines?|peel/i, "drop"],
];
export const askKind = (q: string): AskKind => KINDS.find(([re]) => re.test(q))?.[1] ?? "chat";
