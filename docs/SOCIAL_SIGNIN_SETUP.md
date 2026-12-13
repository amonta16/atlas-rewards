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
