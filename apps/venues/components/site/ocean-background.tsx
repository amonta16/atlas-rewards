/**
 * OceanBackground — the brand background behind every blue band.
 * CP-305: a still grain gradient (soft mesh of the Atlas blues + a film-grain layer), replacing the animated
 * fanning-lines video (CP-230) and the blue-lines artwork. No video, no JavaScript: pure CSS (.s-grain in
 * app/globals.css), so it paints with the first frame and never moves.
 *
 *   variant "ocean" (default): fluted glass on near-black, the blue light to the right (CP-306).
 *   variant "deep": the fluted swirl, for closing bands.
 *   variant "center": the glass mirrored, dark both sides, blue only behind the middle (showcase band).
 *
 * `eager` is kept so older call sites still compile; it no longer changes anything.
 */
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export function OceanBackground({ className, style, tint = true, variant = "ocean" }: {
  className?: string;
  style?: CSSProperties;
  /** @deprecated nothing loads any more; kept for older call sites. */
  eager?: boolean;
  /** A light navy wash on top, so white text reads the same as before. */
  tint?: boolean;
  variant?: "ocean" | "deep" | "center";
}) {
  return <div aria-hidden className={cn("s-grain", variant === "deep" && "s-grain-deep", variant === "center" && "s-grain-center", tint && "s-grain-tint", className)} style={style} />;
}
