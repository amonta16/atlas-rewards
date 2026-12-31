"use client";
/**
 * components/site/app-loops.tsx — "See it in the app": short loops of the real MedSpa App
 * (screen recordings on a 3D phone, made in docs/feature-loops), in a Dermis-style grid.
 * Each video loads and plays only while it's on screen; with reduced motion it stays on its poster.
 */
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useInView } from "@/components/landing/reveal";

const LOOPS = [
  { id: "brand", title: "Your name, your colors, your photos.", line: "Every practice gets its own app. Same features, its own brand." },
  { id: "review", title: "Google reviews that pay her back.", line: "She posts a review, taps that she did, and her points land." },
  { id: "redeem", title: "Points she can actually spend.", line: "She trades points for a reward and gets a code to show at the desk." },
  { id: "membership", title: "Memberships she joins from her phone.", line: "The price, the perks and the treatments included each month, on one page." },
  { id: "scan", title: "A skin scan that leads to a booking.", line: "A selfie gives her a skin score and the treatments that fit." },
];

function Loop({ id, title }: { id: string; title: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { v.preload = "auto"; v.play().catch(() => {}); } else v.pause();
    }, { threshold: 0.25 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <video ref={ref} muted loop playsInline preload="none" poster={`/landing/app-loops/${id}.jpg`} aria-label={title} className="block aspect-[4/3] w-full object-cover">
      <source src={`/landing/app-loops/${id}.webm`} type="video/webm" />
      <source src={`/landing/app-loops/${id}.mp4`} type="video/mp4" />
    </video>
  );
}

export function AppLoops() {
  const v = useInView<HTMLDivElement>({ threshold: 0.1 });
  return (
    <section id="in-the-app" className="s-section scroll-mt-16" aria-labelledby="loops-title">
      <div className="s-wrap">
        <h2 id="loops-title" className="s-h2 max-w-[16ch]">See it in the app.</h2>
        <p className="s-lead mt-5 max-w-[34rem]">Real screens from a practice&apos;s app, recorded on the phone.</p>
        <div ref={v.ref} className={cn("mt-12 grid gap-5 md:grid-cols-2 md:gap-6", v.inView && "s-in")}>
          {LOOPS.map((l, i) => (
            <figure key={l.id} className={cn("s-reveal overflow-hidden rounded-[var(--s-radius)] bg-[#E9E0D3] shadow-[0_30px_60px_-45px_rgba(6,49,143,.25)]", i === 0 && "md:col-span-2 md:grid md:grid-cols-[1.4fr_1fr] md:items-end")} style={{ transitionDelay: `${Math.min(i, 2) * 0.1}s` }}>
              <Loop id={l.id} title={l.title} />
              <figcaption className={cn("bg-white px-6 pb-7 pt-5", i === 0 && "md:h-full md:content-end md:p-10")}>
                <div className={cn("s-h3 text-[1.3rem] leading-tight", i === 0 && "md:text-[1.9rem]")}>{l.title}</div>
                <p className="s-body mt-2 text-[15px]">{l.line}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
