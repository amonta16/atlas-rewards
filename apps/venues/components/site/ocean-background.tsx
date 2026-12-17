/**
 * OceanBackground — the brand background behind every blue band.
 * CP-305: a still grain gradient (soft mesh of the Atlas blues + a film-grain layer), replacing the animated
 * fanning-lines video (CP-230) and the blue-lines artwork. No video, no JavaScript: pure CSS (.s-grain in
 * app/globals.css), so it paints with the first frame and never moves.
 *
 *   variant "ocean" (default): the artwork's blues, sky top-left into navy bottom-right.
 *   variant "deep": navy-led with a sky glow at the top, for closing bands.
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
  variant?: "ocean" | "deep";
}) {
  return <div aria-hidden className={cn("s-grain", variant === "deep" && "s-grain-deep", tint && "s-grain-tint", className)} style={style} />;
}
