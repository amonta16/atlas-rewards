/**
 * CP-336 · "Expires in 3 days", counted in calendar days on the clinic's own clock, so the label
 * changes at the clinic's midnight whatever zone the server or the phone is in. Work it out on the
 * server and pass the text down: the browser then never prints a different day.
 */
export const DEFAULT_TIMEZONE = "America/Los_Angeles"; // same fallback as business_timezone() in the database

export function safeTimezone(tz: string | null | undefined): string {
  const t = tz?.trim();
  if (!t) return DEFAULT_TIMEZONE;
  try { new Intl.DateTimeFormat("en-US", { timeZone: t }); return t; } catch { return DEFAULT_TIMEZONE; }
}

/** The calendar day in a zone, as a day number that can be subtracted. */
function dayNumber(ms: number, tz: string): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(ms);
  const n = (type: string) => Number(p.find((x) => x.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day")) / 86_400_000;
}

/** "Expires in 3 days" · "Expires in 1 day" · "Expires today" · "Expired"; null without a date. */
export function expiresIn(iso: string | null | undefined, tz: string, now = Date.now()): string | null {
  const at = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(at)) return null;
  if (at <= now) return "Expired";
  const days = dayNumber(at, tz) - dayNumber(now, tz);
  return days <= 0 ? "Expires today" : `Expires in ${days} ${days === 1 ? "day" : "days"}`;
}
