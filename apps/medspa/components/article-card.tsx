import { GlideLink } from "./glide";
import type { Article } from "@/lib/articles";
import { minutes } from "@/lib/articles";

/** CP-350: one article, full width: the photo, the title, and the first lines. White on every clinic. */
export function ArticleCard({ a, base }: { a: Article; base: string }) {
  return (
    <GlideLink glideKey={`a:${a.id}`} href={`${base}/learn/${a.id}`} className="block overflow-hidden rounded-[18px] bg-white shadow-card ring-1 ring-line transition active:scale-[0.99]">
      <div data-glide="media" className="aspect-[16/9] bg-page">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.image} alt="" className="h-full w-full object-cover" loading="lazy" />
      </div>
      <div className="px-5 pb-5 pt-4">
        <p data-glide="title" className="w-fit text-[20px] font-semibold leading-[1.2] tracking-[-0.015em]">{a.title}</p>
        <p className="mt-2 line-clamp-3 text-[15.5px] leading-snug text-sub">{a.excerpt}</p>
        <p className="mt-3 text-[14px] font-medium text-faint">{minutes(a)} min read</p>
      </div>
    </GlideLink>
  );
}
