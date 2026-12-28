# AE Rewards 1.1: upright screen + Google / Apple sign-in (CP-333)

This repo is PUBLIC. Never commit keys, passwords or .p8 files. Client ids are public and fine.

| | iPhone | Android |
|---|---|---|
| Version | 1.1 (2) | 1.1 (versionCode 3) |
| Stays upright when tilted | yes | yes, tablets too |
| Sign-in buttons | Apple + Google | Google |

The website never shows the buttons: Supabase's website sign-in carries the MedSpa App name, and the
two apps stay separate. Phones still on 1.0 don't show them either.

## What happens to existing accounts
- Google/Apple with the **same email** opens the existing account. Points, phone, birthday and password stay.
- **New** guest: one short step (name, phone, birthday), then they join.
- Phone already on another account (e.g. Apple "Hide My Email"): no second account. They are sent to
  log in to the one they have; the empty new one is removed.
- Not built: connecting Google/Apple to an account that uses a different email.

## Order
1. Merge the website change. Nothing changes for guests yet: the buttons are off until step 5.
2. Google. 3. Apple. 4. Supabase. 5. Vercel. 6. Build and submit both apps.

## 2. Google Cloud, project `atlas-rewards-a090c`
Not the MedSpa App project: guests see this project's name.
1. OAuth consent screen: External, app name **AE Rewards**, privacy
   `https://www.atlas-engine.app/legal/privacy`, scopes `email profile openid`. **Publish app**.
2. Credentials → OAuth client ID, one of each:
   - **Web application**, "AE Rewards web" (no origins or redirects needed).
   - **iOS**, bundle `com.atlasengine.rewards`.
   - **Android**, package `com.atlasengine.rewards`, SHA-1 of the **App signing key**
     (Play Console → AE Rewards → App integrity → App signing).
   - Optional second Android client with the upload key's SHA-1, for builds not installed from Play.

## 3. Apple Developer
Identifiers → `com.atlasengine.rewards` → tick **Sign in with Apple** → Save.
No Services ID or .p8 needed (app only).

## 4. Supabase → Authentication → Providers
**Add to the end** of each Client IDs list. Don't remove or reorder what is there: the first one runs
the MedSpa website sign-in.
- Google: add `,WEB_CLIENT_ID,IOS_CLIENT_ID`. Leave "Skip nonce checks" off.
- Apple: add `,com.atlasengine.rewards`

## 5. Vercel, project `atlas-rewards`, Production
- `NEXT_PUBLIC_REWARDS_GOOGLE_WEB_CLIENT_ID` = web client id
- `NEXT_PUBLIC_REWARDS_GOOGLE_IOS_CLIENT_ID` = iOS client id
- `NEXT_PUBLIC_REWARDS_APPLE_SIGNIN` = `on`

Redeploy. To switch a button off later, remove its variable and redeploy; no app update needed.

## 6a. Android (this PC)
Create `C:\Users\andre\atlas-keys\rewards-upload.properties` yourself (it stays off the repo):

    storeFile=C:/Users/andre/atlas-keys/<the AE Rewards upload key>
    storePassword=...
    keyAlias=...
    keyPassword=...

Then in `native/venues-shell`: `npm ci`, `npx cap sync android`, and in `android`:
`.\gradlew.bat bundleRelease`. The file is `android/app/build/outputs/bundle/release/app-release.aab`.
Without the properties file it is unsigned and Play refuses it. If Play says versionCode 3 is used,
raise it in `android/app/build.gradle`.

## 6b. iPhone (the Mac)
1. In `native/venues-shell`: `npm ci`, `npx cap sync ios`, then `pod install` in `ios/App`.
2. `App.xcodeproj` build setting **GOOGLE_REVERSED_CLIENT_ID** (Debug and Release): replace
   `com.googleusercontent.apps.SET-ME` with the iOS client id reversed. Google sign-in can't return
   to the app without it.
3. Signing & Capabilities must show Push Notifications and Sign in with Apple.
4. Archive, TestFlight, then submit. Review note: "Sign in with Apple is offered next to Google
   (guideline 4.8). Email sign-in is also available."

## Test before submitting (TestFlight / Play internal testing)
- Tilt the phone: the app stays upright with no white bars.
- Google and Apple with an email that already has an account: same points.
- Google with a new email: the short step, then the app.
- Apple with "Hide My Email" and a phone already on file: sent to log in, no duplicate.
- Cancel the Google/Apple sheet: back on the page, no error.
- Email + password still works; a notification still arrives.

## Tested so far
Android emulator (Android 17, phone and tablet size): stays upright while other apps turn. Sign-in
paths were checked with a simulated phone only. **Not tested:** a real Google or Apple sign-in, and
the iPhone build (needs the Mac).
