/**
 * CP-76.3: Native bridge — the web app's ONLY window into the Capacitor shell.
 *
 * REWRITE (was duck-typing `window.Capacitor`): with a remote-URL shell the
 * injected runtime never reaches the page, so `window.Capacitor` was always
 * undefined and the app behaved as plain web. The reliable pattern for
 * remote-loaded apps (Ionic Portals-style) is the reverse: the WEB APP
 * bundles `@capacitor/core` + plugin JS itself. Core detects the native
 * container via the webview's built-in message interface
 * (`window.androidBridge` on Android, `webkit.messageHandlers` on iOS) —
 * which exists on EVERY page the webview loads, any origin — and routes
 * plugin calls over it. On the regular web, `isNativePlatform()` is false
 * and everything here no-ops (Preferences falls back to localStorage).
 *
 * Plugins are dynamically imported inside each helper: SSR-safe, and the
 * regular web bundle only pulls them on native-gated paths.
 *
 * Why Preferences instead of localStorage for cross-app state: each
 * business lives on its own SUBDOMAIN (different origin → different
 * localStorage). Capacitor Preferences is NATIVE storage reached via the
 * bridge, so the apex /join screen and every business subdomain share it.
 */
import { Capacitor } from "@capacitor/core";


/**
 * CP-218: every bridge call here first downloads a plugin chunk (dynamic
 * import) and then waits on the native side. On a weak connection the chunk
 * request can hang, and the /join boot awaited these with no limit — the
 * "Loading…" splash never ended. Each helper now gives up after a few
 * seconds and returns its normal "nothing" value, so the caller carries on.
 */
const BRIDGE_TIMEOUT_MS = 4000;
function bounded<T>(work: Promise<T>, fallback: T, ms = BRIDGE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    work.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(fallback); });
  });
}

/** True only inside the installed mobile app. */
export function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform(): "ios" | "android" | "web" {
  try {
    const p = Capacitor.getPlatform();
    return p === "ios" || p === "android" ? p : "web";
  } catch {
    return "web";
  }
}

/** Android/iOS build number (integer we bump every store release). */
export async function getAppBuild(): Promise<number | null> {
  if (!isNative()) return null;
  return bounded(getAppBuildRaw(), null);
}
async function getAppBuildRaw(): Promise<number | null> {
  try {
    const { App } = await import("@capacitor/app");
    const info = await App.getInfo();
    const n = parseInt(String(info?.build ?? ""), 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Native key-value storage (shared across all origins in the webview). */
export async function prefGet(key: string): Promise<string | null> {
  return bounded(prefGetRaw(key), null);
}
async function prefGetRaw(key: string): Promise<string | null> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    const r = await Preferences.get({ key });
    return r?.value ?? null;
  } catch {
    return null;
  }
}

export async function prefSet(key: string, value: string): Promise<void> {
  return bounded(prefSetRaw(key, value), undefined);
}
async function prefSetRaw(key: string, value: string): Promise<void> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.set({ key, value });
  } catch {
    /* no-op */
  }
}

export async function prefRemove(key: string): Promise<void> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.remove({ key });
  } catch {
    /* no-op */
  }
}

/**
 * Native camera QR scan. Returns the raw decoded string, or null if
 * unavailable or the user cancelled.
 */
export async function scanQrCode(): Promise<string | null> {
  if (!isNative()) return null;
  try {
    const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } =
      await import("@capacitor/barcode-scanner");
    const r = await CapacitorBarcodeScanner.scanBarcode({
      hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
      scanInstructions: "Point your camera at the business QR code",
    });
    const v = r?.ScanResult ?? null;
    return typeof v === "string" && v.length > 0 ? v : null;
  } catch {
    return null; // cancelled or permission denied
  }
}

/**
 * Play Install Referrer (Android): whatever `?referrer=` carried on the
 * Play Store link — for us, the business join code. No official plugin;
 * duck-typed against community ones if present in the shell. Null when
 * absent (iOS, sideloads, plugin not installed).
 */
export async function getInstallReferrer(): Promise<string | null> {
  return bounded(getInstallReferrerRaw(), null);
}
async function getInstallReferrerRaw(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const plugins = (window as any).Capacitor?.Plugins;
  const p = plugins?.InstallReferrer ?? plugins?.CapacitorInstallReferrer;
  if (!p) return null;
  try {
    const fn = p.getReferrerDetails ?? p.getInstallReferrer ?? null;
    if (!fn) return null;
    const r = await fn.call(p);
    const raw = r?.referrerUrl ?? r?.installReferrer ?? r?.referrer ?? null;
    return typeof raw === "string" && raw.length > 0 ? decodeURIComponent(raw) : null;
  } catch {
    return null;
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

/** Deep links (App Links / Universal Links) while the app is running. */
export function onAppUrlOpen(cb: (url: string) => void): void {
  if (!isNative()) return;
  void (async () => {
    try {
      const { App } = await import("@capacitor/app");
      await App.addListener("appUrlOpen", (e) => {
        if (typeof e?.url === "string") cb(e.url);
      });
    } catch {
      /* no-op */
    }
  })();
}

/**
 * CP-77: Native push registration. Asks for the OS notification
 * permission (Android 13+ shows the system dialog once), registers with
 * FCM, and hands the device token to the callback. Returns false when
 * not native, permission denied, or anything failed — always safe.
 */
// CP-94: registerNativePush runs on every boot / business switch, and each
// call used to add ANOTHER 'registration' listener without removing the old
// one — so one token event fanned out into ~8 duplicate subscribe POSTs per
// session (harmless idempotent upserts, but noisy in the logs). Keep the
// handle module-level and swap it on re-registration.
let pushRegistrationHandle: { remove: () => Promise<void> } | null = null;

export async function registerNativePush(onToken: (token: string) => void): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === "denied") return false; // don't re-nag
    if (perm.receive !== "granted") perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") return false;
    if (pushRegistrationHandle) {
      try { await pushRegistrationHandle.remove(); } catch { /* ignore */ }
      pushRegistrationHandle = null;
    }
    pushRegistrationHandle = await PushNotifications.addListener("registration", (t) => {
      if (typeof t?.value === "string" && t.value.length > 0) onToken(t.value);
    });
    await PushNotifications.register();
    return true;
  } catch {
    return false;
  }
}

/**
 * CP-80: current OS push-permission state inside the shell.
 * "prompt" = the system dialog hasn't been shown yet (web's "default").
 * Returns "unsupported" on the regular web — callers use the browser
 * Notification API there instead.
 */
export async function checkNativePushPermission(): Promise<"granted" | "denied" | "prompt" | "unsupported"> {
  return (await debugNativePushPermission()).state;
}

/**
 * CP-81.2: same check but keeps the underlying error text, so the
 * Profile diagnostics card can show WHY a build reads as unsupported
 * (e.g. Capacitor's "missing POST_NOTIFICATIONS in AndroidManifest"
 * error from an APK built before the CP-81.1 manifest fix).
 */
export async function debugNativePushPermission(): Promise<{
  state: "granted" | "denied" | "prompt" | "unsupported";
  error: string | null;
}> {
  if (!isNative()) return { state: "unsupported", error: "not native" };
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const perm = await PushNotifications.checkPermissions();
    if (perm.receive === "granted") return { state: "granted", error: null };
    if (perm.receive === "denied") return { state: "denied", error: null };
    return { state: "prompt", error: null };
  } catch (e) {
    return {
      state: "unsupported",
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * CP-77: notification tapped (app background/closed) → route to its link.
 * CP-223: also hands back the push's business slug (sent since CP-223), and
 * registers ONCE per webview — the listener used to live inside a
 * "we know the business" branch, so a cold start from a tap (which boots on
 * /join, where no business is known yet) never listened and the tap was lost.
 */
let pushTapRegistered = false;
export function onPushTap(cb: (linkPath: string, slug: string | null) => void): void {
  if (!isNative() || pushTapRegistered) return;
  pushTapRegistered = true;
  void (async () => {
    try {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      await PushNotifications.addListener("pushNotificationActionPerformed", (e) => {
        const d = (e?.notification?.data as Record<string, unknown> | undefined) ?? {};
        const lp = d.link_path;
        const slug = typeof d.slug === "string" && /^[a-z0-9-]+$/.test(d.slug) ? d.slug : null;
        if (typeof lp === "string" && lp.startsWith("/")) cb(lp, slug);
      });
    } catch {
      pushTapRegistered = false;
    }
  })();
}

/**
 * CP-223: a notification tap is taking the user somewhere. Stored for the
 * session so (a) the /join boot screen doesn't race it with its own
 * "open your last business" redirect or the business chooser, and (b) if a
 * page load wins the race anyway, the next page finishes the trip.
 */
const PUSH_TARGET_KEY = "atlas-push-target";
export function setPushTarget(target: string): void {
  try { sessionStorage.setItem(PUSH_TARGET_KEY, JSON.stringify({ target, at: Date.now() })); } catch { /* ignore */ }
}
/** The pending tap target, if one was set in the last 20 seconds. */
export function peekPushTarget(): string | null {
  try {
    const raw = sessionStorage.getItem(PUSH_TARGET_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { target?: string; at?: number };
    if (!v.target || !v.at || Date.now() - v.at > 20_000) { sessionStorage.removeItem(PUSH_TARGET_KEY); return null; }
    return v.target;
  } catch { return null; }
}
export function clearPushTarget(): void {
  try { sessionStorage.removeItem(PUSH_TARGET_KEY); } catch { /* ignore */ }
}

/**
 * CP-91: which business is this webview currently inside?
 *
 * The old logic (in native-shell.tsx AND push-client.ts, separately) only
 * understood SUBDOMAIN routing (`<slug>.atlas-engine.app`). CP-74/81 moved
 * the customer flow to PATH routing on the apex app host
 * (`app.atlas-engine.app/<slug>/app/...`), where the first hostname label
 * is the reserved "app" — so both call sites resolved null (or worse,
 * literally "app"), push registration silently never ran, and
 * push_subscriptions stayed empty. This is the one shared resolver:
 *
 *   1. `<slug>.<root>` subdomain → that label, unless reserved.
 *   2. `app.<root>/<slug>/app/...` → the first path segment, but only when
 *      the SECOND segment is a known business child route — that guard
 *      keeps /join, /j/CODE, /login, /agency etc. from being mistaken for
 *      business slugs.
 */
const RESERVED_HOST_LABELS = new Set([
  "www", "agency", "admin", "api", "app", "mail", "blog", "marketing",
  "support", "help", "docs", "status", "dev", "staging", "test",
]);
const BUSINESS_CHILD_ROUTES = new Set([
  "app", "manage", "frontdesk", "login", "signup",
  "reset-password", "forgot-password",
]);

export function resolveNativeBusinessSlug(): string | null {
  if (typeof window === "undefined") return null;
  const labels = window.location.hostname.split(".");
  if (labels.length >= 3 && !RESERVED_HOST_LABELS.has(labels[0])) {
    return labels[0];
  }
  const segs = window.location.pathname.split("/").filter(Boolean);
  if (segs.length >= 2 && BUSINESS_CHILD_ROUTES.has(segs[1]) && !RESERVED_HOST_LABELS.has(segs[0])) {
    return segs[0];
  }
  return null;
}

/** Keys shared between /join (apex) and the business subdomains. */
export const PREF_LAST_BUSINESS = "atlas-last-business-slug";

/**
 * Accessibility: the websites allow pinch-zoom (WCAG 1.4.4), but inside the
 * native app shell iOS/Android webviews can get stuck zoomed in after a text
 * field gets focus (CP-84). Only there, cap the viewport at 1x.
 */
export function lockNativeZoom(): void {
  try {
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    const c = meta.getAttribute("content") || "";
    if (!/maximum-scale/.test(c)) meta.setAttribute("content", c + ", maximum-scale=1, user-scalable=no");
  } catch { /* no-op */ }
}
