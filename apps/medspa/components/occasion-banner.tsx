/** CP-336 · The strip at the top of Home while a two-gift occasion is waiting: "St. Patrick's Special · Expires in 2 days". */
import { occasionBanner, type GiftChoices } from "@/lib/gift-choices";
import { offerArtPath } from "@/lib/offer-art";

export function OccasionBanner({ choices, expiresIn }: { choices: GiftChoices; expiresIn: string | null }) {
  return (
    <a href="#gifts" className="relative block overflow-hidden bg-ink text-white" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={offerArtPath(choices.slug)} alt="" className="absolute inset-0 h-full w-full object-cover object-[80%_50%]" />
      <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-black/10" />
      <span className="relative flex h-11 items-center justify-between gap-3 px-5">
        <span className="truncate text-[14px] font-semibold">{occasionBanner(choices)}</span>
        {expiresIn && <ExpiresPill text={expiresIn} />}
      </span>
    </a>
  );
}

function ExpiresPill({ text }: { text: string }) {
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-semibold text-ink">
      <span aria-hidden className="h-2 w-2 rounded-full bg-[#D92D20]" />{text}
    </span>
  );
}
