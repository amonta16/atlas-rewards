/**
 * CP-327 · The clinic's icon on the home screen, through the MedSpa App (ClinicIcons.java and
 * ClinicIconsPlugin.swift in native/medspa-shell). App versions before 1.2 and the website don't have
 * the plugin: iconStatus() is null there and nothing about icons is shown.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { IconStatus } from "./clinic-icon-rules";

const ClinicIcons = registerPlugin<{
  status(): Promise<IconStatus>;
  set(o: { clinic: string | null }): Promise<void>;
  leave(): Promise<void>;
  asked(o: { key: string }): Promise<void>;
}>("ClinicIcons");

export const ICON_CHANGED = "ms-icon-changed";

export async function iconStatus(): Promise<IconStatus | null> {
  try { return Capacitor.isPluginAvailable("ClinicIcons") ? await ClinicIcons.status() : null; } catch { return null; }
}

/** null = the normal icon. False when the phone refused. */
export async function setIcon(clinic: string | null): Promise<boolean> {
  try { await ClinicIcons.set({ clinic }); } catch { return false; }
  window.dispatchEvent(new Event(ICON_CHANGED));
  return true;
}

/** Android: go to the home screen, where the new icon is put in place (it closes the app). */
export async function leaveApp(): Promise<void> {
  try { await ClinicIcons.leave(); } catch { /* they can leave the app themselves */ }
}

export async function markAsked(key: string): Promise<void> {
  try { await ClinicIcons.asked({ key }); } catch { /* asked again next time */ }
}
