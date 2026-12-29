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

## Setup, done 2026-12-28
Kept here in case it has to be redone. All ids below are public.

- **Google Cloud `atlas-rewards-a090c`** (not the MedSpa App project): app name AE Rewards, External.
  Web `781538917646-m90mbfb5sosb93mbq6653ivfhot1favp`, iOS `781538917646-1hng5ult8674fkkg5kovtmupmj5cth9o`
  (`.apps.googleusercontent.com`). Android clients for `com.atlasengine.rewards`: one per SHA-1 in
  Play Console -> App signing (current, post-quantum, previous) plus the upload key. If Play's signing
  key is ever upgraded again, add its new SHA-1 or Google sign-in stops on new installs.
- **Apple Developer** `com.atlasengine.rewards`: Sign in with Apple on.
- **Supabase -> Authentication -> Providers**: the web and iOS ids are at the end of Google's Client IDs,
  the bundle id at the end of Apple's. Keep the order: the first one runs the MedSpa website sign-in.
  Leave "Skip nonce checks" off.
- **Vercel `atlas-rewards`, Production**: `NEXT_PUBLIC_REWARDS_GOOGLE_WEB_CLIENT_ID`,
  `NEXT_PUBLIC_REWARDS_GOOGLE_IOS_CLIENT_ID`, `NEXT_PUBLIC_REWARDS_APPLE_SIGNIN=on`. To switch a button
  off, remove its variable and redeploy; no app update needed.

## Android build (this PC)
Create `C:\Users\andre\atlas-keys\rewards-upload.properties` yourself (it stays off the repo):

    storeFile=C:/Users/andre/atlas-keys/<the AE Rewards upload key>
    storePassword=...
    keyAlias=...
    keyPassword=...

Then in `native/venues-shell`: `npm ci`, `npx cap sync android`, and in `android`:
`.\gradlew.bat bundleRelease`. The file is `android/app/build/outputs/bundle/release/app-release.aab`.
Without the properties file it is unsigned and Play refuses it. If Play says versionCode 3 is used,
raise it in `android/app/build.gradle`.

## iPhone build (the Mac)
1. In `native/venues-shell`: `npm ci`, `npx cap sync ios`, then `pod install` in `ios/App`.
2. The Google id is already set (build setting `GOOGLE_REVERSED_CLIENT_ID`).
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
