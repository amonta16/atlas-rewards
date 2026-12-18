/**
 * CP-308 · the funnel headline's accent face: Instrument Serif italic only (one file, ~21 KB).
 * /medspa/app sets its power words ("sales machine") in it; the upright cut isn't loaded there.
 * Same CSS variable as site-fonts.ts, so `font-[family-name:var(--font-site-display)]` works on either.
 */
import localFont from "next/font/local";

export const instrumentSerifItalic = localFont({
  src: "../../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2",
  weight: "400",
  style: "italic",
  display: "swap",
  variable: "--font-site-display",
});
