import Link from "next/link";
import { optimizedUrl } from "@atlas/core/img";
import type { IncludedTreatment } from "@/lib/plans";
import { IcBag, IcNext } from "./icons";

/** CP-345: one thing a membership includes. A roomy card that says what it is straight away, with its own page a tap below. */
export function IncludedCard({ item, href, image, about }: { item: IncludedTreatment; href: string | null; image: string | null; about: string | null }) {
  const pic = image ?? item.image_url ?? null; // CP-279: items off the menu can carry their own picture
  const text = item.note || about;
  return (
    <div className="rounded-[18px] bg-white p-4 ring-1 ring-line/70">
      <div className="flex items-start gap-4">
        <div className="grid h-[84px] w-[84px] shrink-0 place-items-center overflow-hidden rounded-[12px] bg-page">
          {pic
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={optimizedUrl(pic, 240)} alt="" className="h-full w-full object-cover" loading="lazy" />
            : <IcBag className="h-8 w-8 text-ink" />}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <span className="pill-soft">{item.unit.split(" ")[0]}</span>
          <p className="mt-1.5 text-[18.5px] font-semibold leading-snug">{item.name}</p>
          <p className="text-[15.5px] text-sub">{item.quantity} {item.unit}</p>
        </div>
      </div>
      {text && <p className="mt-3.5 text-[16px] leading-relaxed text-sub">{text}</p>}
      {href && (
        <Link href={href} className="-mb-4 mt-4 flex h-14 items-center justify-between border-t border-line text-[16px] font-medium">
          Learn more about this treatment <IcNext className="h-[18px] w-[18px]" strokeWidth={2.2} />
        </Link>
      )}
    </div>
  );
}
