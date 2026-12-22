import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient, getCachedUser } from "@atlas/core/supabase/server";
import { getClinic } from "@/lib/clinic";
import { DEMO_COOKIE } from "@/lib/patient";
import { PhoneLogin, type FinishInfo } from "@/components/phone-login";
import { providerProfile } from "@/lib/provider-profile";
import { needsPhone } from "@/lib/needs-phone";

export const metadata = { title: "Sign in" };

type AuthSettings = { phone: boolean; apple: boolean; google: boolean };

/**
 * Which sign-in doors are open is a Supabase project setting (Phone = Twilio, Apple, Google).
 * Ask it, so the screen switches by itself once one is turned on.
 */
async function authSettings(): Promise<AuthSettings> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { phone: true, apple: false, google: false };
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 60 } });
    const ext = ((await res.json()) as { external?: Record<string, boolean> }).external ?? {};
    return { phone: !!ext.phone, apple: !!ext.apple, google: !!ext.google };
  } catch { return { phone: true, apple: false, google: false }; }
}

export default async function Login({ params, searchParams }: { params: { clinic: string }; searchParams: { next?: string; finish?: string; error?: string; preview_social?: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const home = `/${clinic.slug}`;
  // Only same-clinic paths: never bounce to another site after sign-in.
  const next = searchParams.next && searchParams.next.startsWith(`${home}`) && !searchParams.next.startsWith("//") ? searchParams.next : home;
  const demo = clinic.isExample && clinic.id === "example";
  const user = await getCachedUser().catch(() => null);

  // CP-299: back from Apple/Google with no name on file → the "Almost done" step, pre-filled.
  // CP-319: brand new from Google/Apple → their phone number first (addPhone).
  let finish: FinishInfo | null = null;
  const s = await authSettings();
  const addPhone = !!user && !demo && s.phone && searchParams.finish === "phone" && await needsPhone(createClient(), user);
  if (user && !demo && (searchParams.finish === "1" || searchParams.finish === "phone")) {
    const { data: p } = await createClient().from("profiles").select("full_name, email").eq("id", user.id).maybeSingle();
    const prof = p as { full_name?: string | null; email?: string | null } | null;
    if (!prof?.full_name?.trim()) {
      const info = providerProfile(user);
      finish = { first: info.first, last: info.last, email: prof?.email || info.email };
    }
  }

  // CP-271: picking a clinic now opens this screen first; anyone already signed in goes straight on.
  const signedIn = (demo && !!cookies().get(DEMO_COOKIE)?.value) || !!user;
  if (signedIn && !finish && !addPhone) redirect(next);
  // Local only: show the Apple/Google buttons before they're switched on in Supabase.
  const previewSocial = process.env.NODE_ENV !== "production" && searchParams.preview_social === "1";
  if (previewSocial) { s.apple = true; s.google = true; }
  const textOn = demo || s.phone;
  return (
    <main className="relative mx-auto min-h-[100dvh] max-w-md bg-page">
      {((searchParams.error === "signin" && !finish) || (searchParams.error === "link" && finish)) && (
        <p role="alert" className="absolute inset-x-6 top-[calc(1rem+env(safe-area-inset-top,0px))] z-10 rounded-[14px] bg-[#F7E5E1] px-4 py-3 text-center text-[14px] text-[#A24A3B]">
          {searchParams.error === "link" ? "That account couldn't be added. Type your name and email below instead." : "That sign-in didn't finish. Please try again."}
        </p>
      )}
      <PhoneLogin slug={clinic.slug} clinicName={clinic.name} logoUrl={clinic.logoUrl} next={next} demo={demo} textOn={textOn}
        social={{ apple: s.apple, google: s.google }} finish={finish} addPhone={addPhone} previewSocial={previewSocial} />
    </main>
  );
}
