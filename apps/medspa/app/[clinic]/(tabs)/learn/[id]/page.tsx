import Link from "next/link";
import { notFound } from "next/navigation";
import { optimizedUrl } from "@atlas/core/img";
import { activeTreatments, getClinic } from "@/lib/clinic";
import { articleById, minutes } from "@/lib/articles";
import { SubBar } from "@/components/chrome";
import { IcChat, IcNext } from "@/components/icons";

/** CP-350: one article. It ends with a way to ask, and the clinic's own treatments it talks about. */
export default async function ArticlePage({ params }: { params: { clinic: string; id: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const a = articleById(params.id);
  if (!a) notFound();
  const base = `/${clinic.slug}`;
  const related = a.about ? activeTreatments(clinic).filter((t) => a.about!.test(t.name)).slice(0, 3) : [];

  return (
    <article data-glide-hero={`a:${a.id}`}>
      <SubBar slug={clinic.slug} title="Educate yourself" fallback={`${base}/learn`} />
      <div data-glide="media" className="aspect-[16/10] overflow-hidden bg-page">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.image} alt="" className="h-full w-full object-cover" />
      </div>
      <div className="px-5 pt-6">
        <h2 data-glide="title" className="w-fit text-[29px] font-semibold leading-[1.14] tracking-[-0.022em]">{a.title}</h2>
        <p className="mt-2.5 text-[14.5px] font-medium text-faint">{minutes(a)} min read</p>
        <p className="mt-4 text-[18px] leading-relaxed">{a.excerpt}</p>
        {a.sections.map((s) => (
          <section key={s.title} className="mt-7">
            <h3 className="text-[21px] font-semibold leading-tight tracking-[-0.015em]">{s.title}</h3>
            {s.text && <p className="mt-2 text-[16.5px] leading-relaxed text-sub">{s.text}</p>}
            {s.points && <ul className="mt-2.5 list-disc space-y-2 pl-5 text-[16.5px] leading-snug text-sub marker:text-ink">{s.points.map((p) => <li key={p} className="pl-1">{p}</li>)}</ul>}
          </section>
        ))}
      </div>

      <div className="mt-9 space-y-3 bg-page px-5 pt-6" style={{ marginBottom: "calc(-1 * (var(--bar-room) + env(safe-area-inset-bottom, 0px)))", paddingBottom: "calc(var(--bar-room) + 1.5rem + env(safe-area-inset-bottom, 0px))" }}>
        {clinic.askOn && (
          <Link href={`${base}/ask`} className="flex items-center gap-3.5 rounded-card bg-white p-4 shadow-card">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-page"><IcChat className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">Still have a question?</span><span className="block text-[15px] text-sub">Ask {clinic.name}</span></span>
            <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
          </Link>
        )}
        {related.length > 0 && (
          <section className="pt-2">
            <h3 className="px-1 text-[18.5px] font-semibold tracking-[-0.01em]">Offered at {clinic.name}</h3>
            <ul className="mt-2.5 divide-y divide-line overflow-hidden rounded-card bg-white shadow-card">
              {related.map((t) => (
                <li key={t.id}>
                  <Link href={`${base}/shop/treatment/${t.id}`} className="flex items-center gap-3.5 px-4 py-3">
                    {t.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={optimizedUrl(t.image_url, 120)} alt="" className="h-12 w-12 shrink-0 rounded-[10px] object-cover" loading="lazy" />
                    )}
                    <span className="min-w-0 flex-1 text-[16.5px] font-medium leading-snug">{t.name}</span>
                    <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="px-1 pt-2 text-[14px] leading-relaxed text-sub">
          <p>This is general information, not medical advice. Your provider can tell you what&apos;s right for you.</p>
          {a.sources.length > 0 && (
            <>
              <p className="mt-3 font-semibold text-ink">Sources</p>
              <ul className="mt-1 space-y-1.5">{a.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{s.label}</a></li>)}</ul>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
