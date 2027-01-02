import { optimizedUrl } from "@atlas/core/img";
import type { MedspaTreatment } from "@/lib/medspa";
import { mainArea, type AreaId } from "@/lib/treatment-areas";
import { AreaArt } from "./area-art";

/** CP-346: a treatment's photo, or its drawn picture while the clinic has not added one. Fills its box. */
export function TreatmentPhoto({ t, width, eager }: { t: MedspaTreatment; width: number; eager?: boolean }) {
  if (t.image_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={optimizedUrl(t.image_url, width)} alt="" className="h-full w-full object-cover" loading={eager ? "eager" : "lazy"} />;
  }
  return <NoPhoto id={mainArea(t)} />;
}

export function NoPhoto({ id }: { id: AreaId | null }) {
  return (
    <span className="grid h-full w-full place-items-center bg-[var(--p-soft)]" style={{ ["--area-fill" as string]: "var(--p-tint)" }}>
      {id && <AreaArt id={id} className="h-[52%] w-[52%] text-[color:var(--p-ink)]" />}
    </span>
  );
}
