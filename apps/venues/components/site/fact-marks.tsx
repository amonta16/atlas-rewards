/**
 * CP-305: the small mark beside each fact in the showcase ("Your Stripe", "Banked credit", "Klarna built in"…),
 * so each line reads at a glance. Partner facts carry the partner's real mark on its own brand tile (Stripe,
 * Klarna; paths from Simple Icons, CC0); the rest get a line icon on a tile: frosted white on the blue band
 * (tone "dark"), ice blue on white (tone "light", phones).
 */
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Mark = "stripe" | "klarna" | LucideIcon | LucideIcon[];

const TILE = "grid shrink-0 place-items-center";
const SIZE = { md: "h-10 w-10 rounded-[12px]", sm: "h-7 w-7 rounded-[8px]" };

export function FactMark({ mark, tone = "dark", size = "md" }: { mark: Mark; tone?: "dark" | "light"; size?: "md" | "sm" }) {
  const box = cn(TILE, SIZE[size], tone === "dark" && "shadow-[0_10px_24px_-12px_rgba(2,18,78,.6)]");
  const glyph = size === "md" ? "h-5 w-5" : "h-3.5 w-3.5";
  if (mark === "stripe") return (
    <span className={cn(box, "bg-[#635BFF]")} role="img" aria-label="Stripe">
      <svg viewBox="0 0 24 24" className={size === "md" ? "h-[22px] w-[22px]" : "h-4 w-4"} aria-hidden fill="#fff">
        <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" />
      </svg>
    </span>
  );
  if (mark === "klarna") return (
    <span className={cn(box, "bg-[#FFA8CD]")} role="img" aria-label="Klarna">
      <svg viewBox="0 0 24 24" className={size === "md" ? "h-[18px] w-[18px]" : "h-3.5 w-3.5"} aria-hidden fill="#0B051D">
        <path d="M4.592 2v20H0V2h4.592zm11.46 0c0 4.194-1.583 8.105-4.415 11.068l-.278.283L17.702 22h-5.668l-6.893-9.4 1.779-1.332c2.858-2.14 4.535-5.378 4.637-8.924L11.562 2h4.49zM21.5 17a2.5 2.5 0 110 5 2.5 2.5 0 010-5z" />
      </svg>
    </span>
  );
  const icons = Array.isArray(mark) ? mark : [mark];
  const tile = tone === "dark" ? "bg-white/15 ring-1 ring-inset ring-white/30 backdrop-blur-sm text-white" : "bg-[var(--s-ice)] text-[var(--s-ocean-deep)]";
  return (
    <span className={cn("flex", icons.length > 1 && (size === "md" ? "-space-x-2" : "-space-x-1.5"))} aria-hidden>
      {icons.map((Icon, k) => <span key={k} className={cn(box, tile, k > 0 && tone === "light" && "ring-2 ring-white")}><Icon className={glyph} strokeWidth={2} /></span>)}
    </span>
  );
}
