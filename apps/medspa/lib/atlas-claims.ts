/**
 * CP-326 · Words Atlas never writes for a clinic: results, safety, cure or approval claims, before/afters
 * and price-war superlatives. Used on everything he drafts (a flagged AI version is dropped) and, as a
 * gentle warning, on what staff type into a post. A word list, not legal advice: a person still approves.
 */
const RULES: [RegExp, string][] = [
  [/\b(cures?|curing|heals?|healing|treats? (?:acne|rosacea|melasma|pain|depression|anxiety|migraines?|disease))\b/i, "a medical claim"],
  [/\b(guarantee[ds]?|guaranteed results?|100 ?%|proven|clinically|scientifically|instant(?:ly)? results?|visible results?|see results|real results|amazing results|lasting results|results that)\b/i, "a promise about results"],
  [/\b(permanent(?:ly)?|forever|for good|erase[sd]?|eliminates?|get rid of|melts?|dissolves?|reverses?|anti-?ag(?:e|ing)|turn back (?:the )?clock|years? younger|look younger|wrinkle-?free|flawless|perfect skin)\b/i, "a promise about results"],
  [/\b(painless|pain-?free|risk-?free|no (?:risk|side effects?|downtime|pain)|zero downtime|totally safe|completely safe|safe(?:st)? (?:and|&) effective|100% safe|safest)\b/i, "a safety claim"],
  [/\bFDA\b|\bdoctor[- ]recommended\b/i, "an approval claim"],
  [/\b(best|#1|number one|top[- ]rated|leading|cheapest|lowest price)\b/i, "a claim we can't back up"],
  [/\bbefore (?:and|&|\/) ?afters?\b|\bbefore\/after\b/i, "a before and after"],
  [/\b(lose weight|weight loss|fat loss|slim(?:mer)?|inches off)\b/i, "a weight claim"],
];

/** What's wrong with this text ("a promise about results"), or null when nothing is flagged. */
export function claimIn(text: string): { word: string; why: string } | null {
  for (const [re, why] of RULES) { const m = re.exec(text); if (m) return { word: m[0], why }; }
  return null;
}

/**
 * Menu items Atlas doesn't promote on his own: weight-loss and compounded prescription medicines,
 * treatments with FDA warnings about unapproved products, and intimate treatments. Staff can still make these posts themselves.
 */
const QUIET = /semaglutide|tirzepatide|retatrutide|ozempic|wegovy|mounjaro|zepbound|glp-?1|weight|lipo-?(?:dissolve|mino|c\b|lab)|\bmicc?\b|intimate|vagin|pcdc|kybella|exosome|ketamine|peptide|hormone|testosterone|hcg|stem cell|consult/i;
export const canPromote = (name: string) => !QUIET.test(name) && !claimIn(name);
