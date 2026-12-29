/**
 * CP-333 · Ready-made cards for automated offers (public/offer-art/<slug>.jpg, 1000×600),
 * the same illustrated set the med spa desk uses. A venue never has to make a card: the desk
 * shows this art until they pick their own photo, and saving an offer stores it, so the guest
 * app shows the same picture. URLs are absolute because pushes and emails use them too.
 */
const SLUGS = new Set([
  "birthday", "welcome", "anniversary", "comeback", "custom_occasion", "black_friday", "christmas", "easter",
  "fourth_of_july", "halloween", "labor_day", "memorial_day", "new_years", "st_patricks", "valentines", "summer_kickoff", "mothers_day",
]);

export const OFFER_ART_ORIGIN = "https://www.atlas-engine.app";

export function offerArtPath(slug: string | null | undefined): string {
  const s = (slug ?? "").toLowerCase().replace(/-/g, "_");
  return `/offer-art/${SLUGS.has(s) ? s : "custom_occasion"}.jpg`;
}

export const offerArtUrl = (slug: string | null | undefined): string => `${OFFER_ART_ORIGIN}${offerArtPath(slug)}`;
