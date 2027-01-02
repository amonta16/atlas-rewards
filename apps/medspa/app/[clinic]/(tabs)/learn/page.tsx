import { activeTreatments, getClinic } from "@/lib/clinic";
import { articlesFor } from "@/lib/articles";
import { SubBar } from "@/components/chrome";
import { ArticleCard } from "@/components/article-card";

/** CP-350: every article that fits this clinic's menu. */
export default async function Learn({ params }: { params: { clinic: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const base = `/${clinic.slug}`;
  return (
    <>
      <SubBar slug={clinic.slug} title="Educate yourself" fallback={base} />
      <div data-glide-list className="space-y-4 px-5 pb-6 pt-4">
        {articlesFor(activeTreatments(clinic)).map((a) => <ArticleCard key={a.id} a={a} base={base} />)}
      </div>
    </>
  );
}
