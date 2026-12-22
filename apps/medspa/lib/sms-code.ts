/**
 * CP-319 · Android app: the texted sign-in code in one tap (SmsCodePlugin.java in
 * native/medspa-shell). Older app builds, iPhones (the keyboard offers the code there) and the
 * website don't have the plugin: both functions then return null and nothing changes.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

const SmsCode = registerPlugin<{ listen(): Promise<{ code: string }>; paste(): Promise<{ text: string }> }>("SmsCode");
const has = () => { try { return Capacitor.isPluginAvailable("SmsCode"); } catch { return false; } };

/** Resolves with the 6 digits once the patient taps Allow; null if they don't, or it isn't available. */
export async function waitForTextedCode(): Promise<string | null> {
  if (!has()) return null;
  try { return (await SmsCode.listen()).code || null; } catch { return null; }
}

/** The clipboard through the app; null when this device has to use the browser's own way. */
export async function nativeClipboard(): Promise<string | null> {
  if (!has()) return null;
  try { return (await SmsCode.paste()).text; } catch { return null; }
}
