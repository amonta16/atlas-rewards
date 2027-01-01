/**
 * CP-327 · When to offer a clinic's home-screen icon. No phone or browser access here, so it can be
 * tested: native/medspa-shell/tests/clinic-icons.test.mjs.
 */
export type IconStatus = {
  /** Clinics whose icon is inside the installed app version. */
  clinics: string[];
  /** The clinic whose icon is on (or chosen), null = the normal MedSpa App icon. */
  current: string | null;
  /** Questions this phone has already seen. */
  asked: string[];
  /** Android also shows the clinic's name; an iPhone can't. */
  showsName: boolean;
  /** iPhone changes the icon right away, Android once the patient leaves the app. */
  applies: "now" | "leave";
};
export type IconOffer = { kind: "clinic" | "normal"; key: string };

/** The one question worth asking at this clinic, or null. Each question is asked once per phone. */
export function iconOffer(status: IconStatus | null, slug: string, joined: boolean): IconOffer | null {
  if (!status || !joined || status.current === slug) return null;
  const offer: IconOffer | null = status.clinics.includes(slug)
    ? { kind: "clinic", key: `clinic:${slug}` }
    : status.current ? { kind: "normal", key: `normal:${slug}` } : null; // still wearing another clinic's icon
  return offer && !status.asked.includes(offer.key) ? offer : null;
}

/** What Profile shows: a switch for this clinic's icon, a way back to the normal one, or nothing. */
export function iconRow(status: IconStatus | null, slug: string, joined: boolean): "switch" | "reset" | null {
  if (!status) return null;
  if (status.current === slug || (joined && status.clinics.includes(slug))) return "switch";
  return status.current ? "reset" : null;
}
