/**
 * lib/open-app.ts — CP-323 · links that open a pitch app inside the installed MedSpa App.
 *
 * Android: any med.atlas-engine.app link already opens the app (App Links, assetlinks.json).
 * iPhone: the store build has no universal links yet, but it does register the Google sign-in URL
 * scheme below, so a link on that scheme brings it to the front and @capacitor/app reports the URL
 * (appUrlOpen). NativeBridge then goes to the pitch app. Only pitch app slugs are accepted, so a
 * link can never send the app anywhere else. Replace with universal links in the next iPhone build.
 */
export const TOUR_SLUG_RE = /^pv-tour-[a-z0-9-]{3,56}$/;
export const IOS_SCHEME = "com.googleusercontent.apps.415400925495-kgmj39ihv6bmq7vntatpakanonrc91qh";
export const ANDROID_PACKAGE = "com.atlasengine.medspa";

export const iosOpenUrl = (slug: string) => `${IOS_SCHEME}://open/${slug}`;
export const androidOpenUrl = (slug: string, host: string) =>
  `intent://${host}/${slug}#Intent;scheme=https;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(`https://${host}/${slug}`)};end`;

/** The path to show for a URL the app was opened with, or null when it isn't one of ours. */
export function pathFromOpenUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.startsWith(`${IOS_SCHEME}:`)) return null;
  const slug = url.slice(IOS_SCHEME.length + 1).match(/^\/{0,2}open\/([a-z0-9-]+)\/?$/)?.[1] ?? "";
  return TOUR_SLUG_RE.test(slug) ? `/${slug}` : null;
}
