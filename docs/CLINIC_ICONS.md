# Clinic icons in the MedSpa App (CP-327)

A patient who joins a clinic is asked once whether the app should wear that clinic's icon. Phones only allow
icons that shipped inside the installed app, so **a new clinic's icon needs a new version in both stores.**

| | iPhone | Android |
|---|---|---|
| Icon | yes, Apple shows its own message | yes, applied when the app closes |
| Name under the icon | **no, always "MedSpa App"** (iOS has no way to change it) | yes |

Until the new version is out, that clinic's patients see the normal icon and are not asked. After they update,
they are asked on their next visit to the clinic's Home. Older app versions and the website never ask.

## When a store build is needed
- A new clinic goes live, or a clinic changes its **app icon** or **name**: yes.
- Colors, photos, treatments, prices, anything inside the app: no.
- A clinic leaves: no. Its icon stays in the app on purpose (`"retired": true`).

Batch it: one release can carry any number of clinics.

## 1. On this PC: pull the icons
Needs Node 22.6+ and `apps/medspa/.env.local`.
```powershell
npm --prefix native/medspa-shell ci
npm --prefix native/medspa-shell run icons
npm --prefix native/medspa-shell test
```
Read the report:
- **MISSING ICON / POOR ICON**: that clinic is not in this release. Upload a better one in the App Builder, run again.
- **COULD LOOK BETTER**: it ships. A square 1024×1024 symbol without small text looks best.
- **LEFT OUT**: demo, pitch, showcase, paused and archived clinics. Test businesses go in `native/medspa-shell/clinic-icons/exclude.json`.

Have each clinic's written OK to use its logo (App Review 5.2.1). Never delete a clinic from `registry.json` by hand.

## 2. Raise the version
- Android: `versionCode` +1 and `versionName` in `native/medspa-shell/android/app/build.gradle`.
- iPhone: `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` +1, both twice, in `native/medspa-shell/ios/App/App.xcodeproj/project.pbxproj`.

Commit, open a pull request, merge. The website part must be live before the apps are released.

## 3. Android, on this PC
Needs the upload key in `~/atlas-keys` (never in the repo).
```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npm --prefix native/medspa-shell run sync
npm --prefix native/medspa-shell run bundle
```
Upload `native/medspa-shell/android/app/build/outputs/bundle/release/app-release.aab` in Play Console → Production → Create new release.

## 4. iPhone, on the Mac
1. `git pull` on `main`, then in `native/medspa-shell`: `npm ci`, `npx cap sync ios`, `npx cap open ios`. Do not run `npm run icons` there; the icons are already committed.
2. In Xcode, target App → Build Settings → search "Alternate App Icon Sets": every clinic in `registry.json` is listed as `Clinic-<slug>`.
3. Run on a **real iPhone** and go through the list below.
4. Product → Archive → Distribute App → App Store Connect. Submit with the review note below.

### Check on a real iPhone
- [ ] Join a clinic that has an icon: the question appears once, "Use this icon" changes it, Apple's message shows.
- [ ] Force-quit, reopen, restart the phone: the icon stays, no second question.
- [ ] Install the next build over it: the icon stays.
- [ ] Profile: the switch turns it off and on.
- [ ] Sign out: the icon stays. Another clinic: its own question, or "Go back to the normal icon?" if it has none.
- [ ] Sign-in, push notifications and clinic links still work (the app's start screen class changed in 1.2).

### Note for App Review
> MedSpa App is one app for many med spas. A patient picks their clinic and the app shows that clinic's pages (guideline 4.2.6, "picker" model). After joining a clinic, the patient can choose to show that clinic's icon on their Home Screen. It is optional, asked once, and can be undone in Profile. We have each clinic's permission to use its logo. To see it: search "Dermscapes", sign in, and open Home.

Risk to know about: guideline 2.3.8 asks that alternate icons be "similar to avoid creating confusion". If Apple objects,
the app can ship without clinic icons by removing the `Clinic-…` names from "Alternate App Icon Sets"; the question then never appears.

## How it works
- `scripts/clinic-icons.mjs` writes both projects from `clinic-icons/registry.json`; `npm run icons:check` proves they match.
- Android: one `<activity-alias>` per clinic, switched by `ClinicIcons.java`. The alias `.MainActivity` must keep its name forever, or shortcuts made by version 1.1 break.
- iPhone: one alternate icon set per clinic, switched by `ClinicIconsPlugin.swift`.
- Website: `apps/medspa/lib/clinic-icon-rules.ts` (when to ask), `components/clinic-icon.tsx` (the question and the Profile row).
