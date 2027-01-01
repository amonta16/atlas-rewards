/** Shared by the server and the browser: the example clinics' saves cookie ({ slug: [keys] }). */
export const DEMO_SAVES_COOKIE = "ms_demo_saves";
export const SAVE_KEY = /^[ti]:[A-Za-z0-9_.-]{1,80}$/;

export function readDemoSaves(raw: string | undefined): Record<string, string[]> {
  try {
    const v = JSON.parse(decodeURIComponent(raw ?? "")) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).map(([slug, keys]) =>
      [slug, (Array.isArray(keys) ? keys : []).filter((k): k is string => typeof k === "string" && SAVE_KEY.test(k)).slice(0, 30)]));
  } catch { return {}; }
}
