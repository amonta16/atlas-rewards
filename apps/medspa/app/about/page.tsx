import type { Metadata } from "next";

/**
 * CP-300 · public "MedSpa App" page (no sign-in). Google's OAuth branding check needs a home page that
 * names the app exactly as the consent screen does and says what it's for; "/" sends people straight
 * to /find or their clinic, so this page is the home page given to Google (and a plain link to share).
 */
export const metadata: Metadata = {
  title: "MedSpa App: your med spa's rewards, memberships and care in one app",
  description:
    "MedSpa App is the patient app for med spas that use Atlas Engine: rewards, memberships, treatment history, offers and booking for your clinic.",
};

const APP_STORE = "https://apps.apple.com/us/app/medspa-app/id6839151949";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.atlasengine.medspa";

const FEATURES: [string, string][] = [
  ["Rewards", "Earn points on visits and purchases and unlock rewards at your clinic."],
  ["Memberships and packages", "See your plan, what's left on your packages, and buy more in the app."],
  ["Your care history", "Treatments your clinic logs for you, aftercare notes, and when you're due again."],
  ["Offers and gifts", "Birthday treats, referral rewards and offers from your clinic, all in one place."],
  ["Booking and the shop", "Book your next visit and buy products or gift cards from your clinic."],
  ["Optional AI skin scan", "Take a selfie for a quick skin check with treatment ideas. Your photo isn't stored."],
];

export default function About() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-6 pb-16 pt-14 text-ink">
      <img src="/medspa-app-icon.png" alt="MedSpa App icon" width={72} height={72} className="rounded-[18px] shadow-card" />
      <h1 className="mt-6 text-4xl font-extrabold tracking-tight">MedSpa App</h1>
      <p className="mt-3 text-lg leading-relaxed text-sub">
        MedSpa App is the patient app for med spas that use Atlas Engine. Find your clinic, then keep your rewards,
        memberships, treatment history, offers and bookings for that clinic in one place.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <a href={APP_STORE} className="rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white">Download on the App Store</a>
        <a href={PLAY_STORE} className="rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white">Get it on Google Play</a>
        <a href="/find" className="rounded-full border border-line bg-white px-5 py-3 text-sm font-semibold">Open in your browser</a>
      </div>

      <h2 className="mt-12 text-xl font-bold">What you can do</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {FEATURES.map(([t, d]) => (
          <li key={t} className="rounded-card bg-white p-4 shadow-soft">
            <p className="font-semibold">{t}</p>
            <p className="mt-1 text-sm leading-relaxed text-sub">{d}</p>
          </li>
        ))}
      </ul>

      <h2 className="mt-12 text-xl font-bold">Signing in</h2>
      <p className="mt-3 leading-relaxed text-sub">
        You can use the app as a guest, or create an account with your phone number, your email, Sign in with Apple
        or Sign in with Google. When you sign in with Apple or Google, MedSpa App receives only your name and email
        address, and uses them to create your account at your clinic and send your receipts and rewards. We never
        sell your information.
      </p>

      <h2 className="mt-12 text-xl font-bold">Who makes it</h2>
      <p className="mt-3 leading-relaxed text-sub">
        MedSpa App is made by Atlas Engine LLC, which builds apps for local businesses. Each clinic runs its own space
        in the app and controls its patients&apos; information.
      </p>

      <nav className="mt-12 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-sm text-sub">
        <a href="https://www.atlas-engine.app/legal/privacy" className="underline">Privacy Policy</a>
        <a href="https://www.atlas-engine.app/legal/terms" className="underline">Terms of Service</a>
        <a href="mailto:hello@atlas-engine.app" className="underline">hello@atlas-engine.app</a>
      </nav>
    </main>
  );
}
