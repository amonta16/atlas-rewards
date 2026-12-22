# Continue with Apple / Google: setup (CP-299)

The code is live on med.atlas-engine.app (PR #53). The buttons stay hidden until each provider is
switched on in Supabase, and inside the MedSpa App until a build with the plugin is installed.

| Where | Apple | Google |
|---|---|---|
| Website (Safari, Chrome) | yes | yes |
| MedSpa App on iPhone (1.1+) | yes | yes |
| MedSpa App on Android (1.1+) | no (not required by Google Play) | yes |

Supabase project: `gqmjpntzupnmjooszvcd`. Its callback URL, used below:
`https://gqmjpntzupnmjooszvcd.supabase.co/auth/v1/callback`

---

## 1. Google Cloud (console.cloud.google.com), about 15 min

Use the same Google Cloud project for all three ids.

1. **APIs & Services → OAuth consent screen**: External, app name **MedSpa App**, support email,
   logo optional, privacy policy `https://www.atlas-engine.app/legal/privacy`, terms
   `https://www.atlas-engine.app/legal/terms`. Scopes: `email`, `profile`, `openid` only.
   Then **Publish app** (in "Testing" only listed test users can sign in).
2. **Credentials → Create credentials → OAuth client ID**, three times:
   - **Web application**, name "MedSpa web".
     Authorized JavaScript origins: `https://med.atlas-engine.app`.
     Authorized redirect URIs: `https://gqmjpntzupnmjooszvcd.supabase.co/auth/v1/callback`.
     Copy the **Client ID** and **Client secret**.
   - **iOS**, bundle ID `com.atlasengine.medspa`. Copy the **Client ID** (and note the
     "iOS URL scheme", which is the client id reversed: `com.googleusercontent.apps.…`).
   - **Android**, package `com.atlasengine.medspa`, SHA-1 = the **App signing key** SHA-1 from
     Play Console → MedSpa App → Test and release → App integrity → App signing.
     (Add a second Android client with the **upload key** SHA-1 if you want Google sign-in to
     work in builds you install yourself before they go through Play.)
     No value to copy: Google only checks that it exists.

## 2. Apple Developer (developer.apple.com/account), about 15 min

1. **Identifiers → `com.atlasengine.medspa`** → tick **Sign in with Apple** → Save.
   (The app's entitlement is already in the code.)
2. **Identifiers → + → Services IDs**: description "MedSpa web sign-in", identifier e.g.
   `app.atlas-engine.med.signin`. Tick **Sign in with Apple → Configure**: primary App ID
   `com.atlasengine.medspa`, domain `gqmjpntzupnmjooszvcd.supabase.co`, return URL
   `https://gqmjpntzupnmjooszvcd.supabase.co/auth/v1/callback`. Save.
3. **Keys → +**: name "MedSpa Sign in with Apple", tick **Sign in with Apple** (primary App ID
   `com.atlasengine.medspa`). Download the **.p8** file (only once!), note the **Key ID**, and
   your **Team ID** (top right of the account page). Keep the .p8 private.

## 3. Supabase (supabase.com/dashboard → project → Authentication), about 5 min

1. **Sign In / Providers → Google**: enable.
   Client IDs: `WEB_CLIENT_ID,IOS_CLIENT_ID` (comma, no space).
   Client Secret: the web client secret. Leave "Skip nonce checks" **off** (the app sends a nonce).
2. **Sign In / Providers → Apple**: enable.
   Client IDs: `app.atlas-engine.med.signin,com.atlasengine.medspa` (Services ID first).
   Secret Key: Supabase needs a signed secret made from the .p8 + Key ID + Team ID + Services ID
   (the Apple provider page links its generator). **It expires after 6 months**: put a reminder
   in your calendar to make a new one. Only the website flow uses it; the iPhone app doesn't.
3. **URL Configuration → Redirect URLs**: add `https://med.atlas-engine.app/auth/callback`.

The website buttons appear within about a minute of switching a provider on.

## 4. Vercel (atlas-medspa project → Settings → Environment Variables, Production)

These are public ids, not secrets:
- `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` = the web client id
- `NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID` = the iOS client id

Redeploy. (Only the app needs these; the website buttons work without them.)

## 5. iPhone build 1.1 (the Mac)

1. Pull `main`. In `native/medspa-shell`: `npm ci`, then `npx cap sync ios`.
2. **Info.plist → URL types**: already done (CP-301): scheme
   `com.googleusercontent.apps.415400925495-kgmj39ihv6bmq7vntatpakanonrc91qh` (the iOS client id
   reversed). Google sends people back to the app through it. Change it only if the iOS client changes.
3. Xcode → App target → Signing & Capabilities: **Sign in with Apple** should show (from
   `App.entitlements`). If not, click + Capability → Sign in with Apple.
4. Version is set to **1.1 (2)**. If App Store Connect says build 2 is taken, raise
   `CURRENT_PROJECT_VERSION`.
5. Archive → upload → submit. Review note: "Sign in with Apple is offered next to Google
   (guideline 4.8). Phone number and email sign-in also available."

## 6. Android build 1.1 (Windows, this PC)

Version is set to **1.1 (versionCode 2)**.

```powershell
cd C:\Users\andre\code\atlas-content\native\medspa-shell
npm ci
npx cap sync android
npm run bundle
```

Upload `android/app/build/outputs/bundle/release/app-release.aab` to Play Console (keystore in
`~/atlas-keys`, same as 1.0).

## How it works (for whoever touches it next)

- Web: `supabase.auth.signInWithOAuth` → Apple/Google → Supabase → `/auth/callback` (apps/medspa).
- App: `@capgo/capacitor-social-login` → ID token + nonce → `supabase.auth.signInWithIdToken`.
  Code: `apps/medspa/lib/social-login.ts`; buttons in `components/phone-login.tsx`.
- Someone whose verified Google/Apple email matches an existing account is signed in to that
  account (Supabase links identities by verified email), so their points carry over.
- Apple shares a name only on the first sign-in; with no name on file the patient gets the
  "Almost done" step, pre-filled with what we have.

---

# Atlas Rewards app (Flippo's and every venue): setup

Same buttons as the MedSpa App, in the venues app (`apps/venues`, www.atlas-engine.app and every
business subdomain) and the **Atlas Rewards** phone app (`native/venues-shell`, bundle / package
`com.atlasengine.rewards`). It reuses the Google Cloud project, Apple keys and Supabase providers you
already set up above; this only adds the Atlas Rewards pieces.

| Where | Apple | Google |
|---|---|---|
| Website (Safari, Chrome), log-in and sign-up screens | yes | yes |
| Atlas Rewards app on iPhone (next build) | yes | yes |
| Atlas Rewards app on Android (next build) | no (not required by Google Play) | yes |
| Demo businesses (`is_demo`, or a name ending in "demo") and the front-desk sign-in | no | no |

Nothing shows until you finish step R4 (the `SOCIAL_SIGNIN` switch), so the order below is safe.

What guests see: "Sign in with Google / Apple" at the top of the log-in screen, "Sign up with
Google / Apple" at the top of the sign-up form. A new guest then gets one short **Almost done**
screen for their phone number and birthday (Google/Apple only give the name and email). Someone who
already has an account with the same email is signed in to it, points and all.

## R1. Google Cloud (console.cloud.google.com), about 10 min

Open the **same project** as the MedSpa App ids (top bar → project picker).

1. **APIs & Services → Credentials → + Create credentials → OAuth client ID**:
   - Application type **iOS**. Name "Atlas Rewards iPhone". Bundle ID `com.atlasengine.rewards`.
     Click **Create**. Copy the **Client ID** (ends in `.apps.googleusercontent.com`). Keep this
     tab open: you need it in R3, R4 and R5.
2. **+ Create credentials → OAuth client ID** again:
   - Application type **Android**. Name "Atlas Rewards Android". Package name
     `com.atlasengine.rewards`. SHA-1: open **Play Console → Atlas Rewards → Test and release →
     App integrity → App signing**, copy the **App signing key certificate → SHA-1**, paste it.
     Click **Create**. Nothing to copy: Google only checks it exists.
   - Optional: one more Android client with the **Upload key certificate** SHA-1 (same Play page),
     so Google sign-in also works in builds you install yourself before they go through Play.
3. Recommended: **APIs & Services → OAuth consent screen → Branding** (or "Edit app"). The app
   name there is what Google shows guests ("continue to …"). If it says **MedSpa App**, Flippo's
   guests will see that too. Change it to **Atlas Engine** and save. (This also changes what
   MedSpa patients see. If Google asks to re-verify the brand, it keeps working while it checks.)

## R2. Apple Developer (developer.apple.com/account), about 5 min

1. **Certificates, Identifiers & Profiles → Identifiers** → click **com.atlasengine.rewards**
   (Atlas Rewards).
2. Scroll to **Sign In with Apple**, tick it. If an **Edit** / **Configure** button appears, choose
   **Enable as a primary App ID** and Save.
3. Click **Save** (top right) → **Confirm**.

No new key or Services ID: the website keeps using the MedSpa ones, and the iPhone app needs none.
If Xcode later says the provisioning profile doesn't include Sign in with Apple, open Xcode →
Settings → Accounts → your team → **Download Manual Profiles**, then build again.

## R3. Supabase (supabase.com/dashboard → project `gqmjpntzupnmjooszvcd` → Authentication), about 5 min

1. **Sign In / Providers → Google** → **Client IDs**: put a comma at the end of what's there and
   add the new iOS client id from R1 (no spaces). It becomes
   `WEB_CLIENT_ID,MEDSPA_IOS_CLIENT_ID,REWARDS_IOS_CLIENT_ID`. Click **Save**. Leave everything else.
2. **Sign In / Providers → Apple** → **Client IDs**: add `,com.atlasengine.rewards` at the end.
   It becomes `app.atlas-engine.med.signin,com.atlasengine.medspa,com.atlasengine.rewards`.
   Click **Save**. (Don't touch the Secret Key.)
3. **URL Configuration → Redirect URLs → Add URL**, add these two (skip any already listed):
   - `https://www.atlas-engine.app/auth/callback`
   - `https://*.atlas-engine.app/auth/callback` (the businesses' own addresses, like
     `flippos.atlas-engine.app`)

## R4. Vercel (project **atlas-rewards** → Settings → Environment Variables, Production)

Add three. None are secrets:
- `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` = the **web** client id (the same one the MedSpa project has)
- `NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID` = the **Atlas Rewards iPhone** client id from R1
- `SOCIAL_SIGNIN` = `on` (the switch: the website buttons appear once this is on)

Then **Deployments → the latest → ⋯ → Redeploy**. Check www.atlas-engine.app → Flippo's → Log in:
Google and Apple are at the top. To turn them off again, delete `SOCIAL_SIGNIN` and redeploy.

## R5. iPhone build (the Mac)

1. Tell Claude the **Atlas Rewards iPhone client id** from R1. It goes into
   `ios/App/App/Info.plist` as a URL type (the id reversed:
   `com.googleusercontent.apps.…`). Google sends people back to the app through it; without it the
   app closes when someone taps Google. (Already done in code: the plugin, the Sign in with Apple
   entitlement `App/App.entitlements`, Firebase pinned to 12.19.)
2. In `native/venues-shell`: `npm ci`, then `npx cap sync ios`.
3. Open `ios/App/App.xcworkspace` (the workspace, not the project) in Xcode. App target →
   **Signing & Capabilities**: **Sign in with Apple** should be listed. Push Notifications isn't
   there yet; add it with **+ Capability** if Atlas Rewards push should work on iPhone.
4. Raise **Version** / **Build** if App Store Connect already has 1.0 (1). Archive → upload →
   submit. Review note: "Sign in with Apple is offered next to Google (guideline 4.8). Email and
   password sign-in also available." Give the reviewer an email + password account.

## R6. Android build

1. In `native/venues-shell`: `npm ci`, then `npx cap sync android`.
2. Raise `versionCode` in `android/app/build.gradle` (it's 2 now: make it 3) and `versionName`
   (e.g. "1.1").
3. Build the signed bundle the same way as the last Atlas Rewards release, upload the `.aab` to
   Play Console.

## How it works (Atlas Rewards)

- Web: `signInWithOAuth` → Google/Apple → Supabase → `apps/venues/app/auth/callback` → the app,
  or **Almost done** (`/<business>/signup?finish=1`) when the profile has no phone or birthday.
- App: the plugin gets an ID token → `signInWithIdToken` (with a nonce), same as the MedSpa App.
  The web app reaches the plugin through `registerPlugin("SocialLogin")` (it's on Capacitor 7,
  the plugin's npm package wants 8).
- Code: `apps/venues/lib/social-login.ts`, `lib/social-settings.ts` (when buttons show),
  `components/auth/social-buttons.tsx`, `app/[business]/login`, `app/[business]/signup`.
- "Almost done" asks only what's missing and runs the same checks as the form: one account per
  phone (CP-59), birthday set once (CP-46), then enrollment, referral and the notification choice.
- Older app builds without the plugin show no buttons, so nobody taps one that can't work.
