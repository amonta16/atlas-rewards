import { getBusinessBySlug } from "@/lib/data/customer-app";
import type { SocialEnabled } from "@/lib/social-login";

/**
 * Server side: may this business's sign-in screens offer Apple / Google? All of:
 *  - SOCIAL_SIGNIN=on in this app's environment (Vercel). The Supabase providers are already on for
 *    the MedSpa App, so without this switch the buttons would appear here before this app's own
 *    setup (redirect URLs, client ids) is done. Off = exactly today's screens.
 *  - not a demo business (is_demo, or a slug that is or ends in "demo", e.g. the-fun-zone-demo): sales
 *    demos keep the plain screens, like MedSpa's example clinic.
 *  - the provider is switched on in Supabase (asked live, cached a minute).
 * The device then narrows it down (lib/social-login.ts socialProviders: app builds without the
 * plugin show none, Android shows no Apple).
 * Local only: ?preview_social=1 shows both, for a look before anything is switched on.
 */
const NONE: SocialEnabled = { apple: false, google: false };

async function supabaseProviders(): Promise<SocialEnabled> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NONE;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 60 } });
    const ext = ((await res.json()) as { external?: Record<string, boolean> }).external ?? {};
    return { apple: !!ext.apple, google: !!ext.google };
  } catch { return NONE; }
}

export async function socialFor(slug: string, previewParam?: string | string[]): Promise<SocialEnabled> {
  if (process.env.NODE_ENV !== "production" && previewParam === "1") return { apple: true, google: true };
  if (process.env.SOCIAL_SIGNIN !== "on") return NONE;
  const business = await getBusinessBySlug(slug).catch(() => null);
  if (!business || isDemo(slug, business.is_demo)) return NONE;
  return supabaseProviders();
}

function isDemo(slug: string, flagged: boolean | null | undefined): boolean {
  return !!flagged || slug === "demo" || slug.endsWith("-demo");
}
