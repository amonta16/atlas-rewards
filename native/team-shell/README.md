# Atlas Team: the staff app (CP-293, under construction)

The phone app for med spa teams: sign in, pick the clinic, use the front desk,
and add photos and videos to the clinic's shared content pool.

It is a **remote-URL Capacitor shell**, the same pattern as `native/medspa-shell`:
the webview loads the live `https://med.atlas-engine.app/team`, so every web
deploy reaches the app without a store review.

| | Patient app (`medspa-shell`) | Atlas Team (`team-shell`) |
|---|---|---|
| App id | `com.atlasengine.medspa` | `com.atlasengine.team` |
| Name on the phone | MedSpa App | Atlas Team (working name) |
| Opens | `/` → the patient's clinic | `/team` → sign-in → clinic picker → `/<slug>/desk` |
| User agent mark | `MedSpaApp/1` | `AtlasTeam/1` (desk shows "Switch clinic" + "Sign out") |
| App Links | claims `med.atlas-engine.app` | none, on purpose: clinic links stay with the patient app |
| Look | champagne | desk grey `#F4F5F7`, ink icon with three people |

## The web side (apps/medspa)

- `app/team/page.tsx`: signed out → `components/team/team-login.tsx`; signed in →
  `components/team/clinic-picker.tsx` (clinics from `business_users`, every med spa
  for Atlas admins). One clinic, or the last one picked (`atlas_team_clinic`
  cookie), opens its desk straight away. `/team?pick=1` always shows the list.
- `/auth/signout?next=/team` signs out back to the team sign-in and forgets the clinic.
- The desk's Content tab (`components/desk/content-view.tsx`) is where staff add
  content. It is hidden from clients for now (Atlas admins + `CONTENT_POOL_SLUGS`).

## Build

```powershell
cd native/team-shell
npm install
npx cap sync
npm run android   # opens Android Studio
```

Icons and splash come from `assets/` (`npm run assets` regenerates them).
Release signing reads `%USERPROFILE%\atlas-keys\team-upload.properties` (same
format as the patient app's); without it, release builds are unsigned.

## Before it can ship (Andrew)

1. **Name and icon.** "Atlas Team" and the three-people icon are placeholders.
2. **Firebase.** Add an Android app `com.atlasengine.team` (and an iOS app) to
   the med spa Firebase project, then put `google-services.json` in
   `android/app/` and `GoogleService-Info.plist` in `ios/App/App/`. Push works
   only after this, and the iOS AppDelegate needs the same FCM token hand-off
   as `medspa-shell` (copy its `AppDelegate.swift` and add the Firebase SPM packages).
3. **Upload key.** Create a new upload keystore (do not reuse the patient app's)
   and `team-upload.properties`.
4. **Store listings.** Play: a new app, internal testing track first. iOS: a new
   bundle id in App Store Connect. Staff-only apps need a demo staff login for review.

## Not built yet

- Staff push (new booking, shop order, "your content is ready"): the sender
  exists (`apps/medspa/lib/fcm-server.ts`); staff tokens and triggers don't.
- "Share to Atlas" from the phone's Photos app (iOS share extension, Android
  share intent) and background uploads for big videos.
