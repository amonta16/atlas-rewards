/**
 * CP-289 · where the email's wheel picture lives (safe to import in the browser: no image code here).
 * The picture itself is drawn by lib/automations/wheel-image.tsx at /api/email/wheel/<id>.
 */

/** Short version string: changes whenever the wheel would look different, so caches never show an old one. */
export function wheelVersion(slices: { kind?: string | null; label: string | null; imageUrl?: string | null }[], primary: string | null | undefined): string {
  const s = JSON.stringify([primary ?? "", slices.map((w) => [w.kind, w.label, w.imageUrl ?? ""])]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Path of the picture; put it on a full URL with businessUrl (or the page's origin in a preview). */
export function wheelImagePath(businessId: string, slices: { kind?: string | null; label: string | null; imageUrl?: string | null }[], primary: string | null | undefined): string {
  return `/api/email/wheel/${businessId}?v=${wheelVersion(slices, primary)}`;
}
