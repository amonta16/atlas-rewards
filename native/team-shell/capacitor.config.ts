import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Atlas Team — the staff app for med spa teams (CP-293). Working name: the
 * store name is Andrew's call before any listing.
 *
 * Remote-URL app, same pattern as native/medspa-shell: the webview loads the
 * LIVE med.atlas-engine.app/team, so every web deploy reaches the app with no
 * store review. /team signs staff in, remembers their clinic and opens its
 * front desk (/<slug>/desk), which already works on a phone.
 *
 * Kept apart from the patient app on purpose (own app id, name, icon, user
 * agent), so the patient app's store listings stay clean.
 *
 * Native pieces:
 *   - app                → Android back button walks web history
 *   - push-notifications → staff alerts (new booking, content ready). Needs a
 *                          Firebase app for com.atlasengine.team first; see README.
 * Camera and photo library: the desk's file inputs (Content tab) open the
 * system picker; Capacitor's WebChromeClient handles the Android side,
 * Info.plist strings the iOS side.
 */
const config: CapacitorConfig = {
  appId: "com.atlasengine.team",
  appName: "Atlas Team",
  webDir: "www",
  // The web app checks this to show "Switch clinic" and route sign-out back to /team.
  appendUserAgent: "AtlasTeam/1",
  server: {
    url: "https://med.atlas-engine.app/team",
    allowNavigation: ["med.atlas-engine.app", "atlas-engine.app", "*.atlas-engine.app"],
    errorPath: "error.html",
  },
  android: {
    allowMixedContent: false,
  },
  ios: {
    // Desk grey while the live site loads, so the splash does not cut to white.
    backgroundColor: "#F4F5F7",
  },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
