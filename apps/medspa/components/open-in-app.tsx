"use client";
import { useEffect, useState } from "react";
import { isNativeApp } from "@/lib/native";
import { androidOpenUrl, iosOpenUrl } from "@/lib/open-app";

/** CP-323 · already in the app or on a computer → straight to the pitch app. On a phone's browser → one button into the MedSpa App. */
export function OpenInApp({ slug, name, logoUrl }: { slug: string; name: string; logoUrl: string | null }) {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iphone|ipod|ipad/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const android = /android/i.test(ua);
    if (isNativeApp() || (!ios && !android)) { window.location.replace(`/${slug}`); return; }
    setHref(ios ? iosOpenUrl(slug) : androidOpenUrl(slug, window.location.host));
  }, [slug]);
  return (
    <main className="mx-auto grid min-h-[100dvh] max-w-md place-items-center px-6 text-center">
      <div className="w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logoUrl && <img src={logoUrl} alt="" className="mx-auto max-h-20 max-w-[220px] object-contain" />}
        <h1 className="mt-6 text-[28px] font-semibold leading-tight tracking-[-0.02em]">{name}</h1>
        {href && (
          <>
            <a href={href} className="btn-ink mt-8">Open in the MedSpa App</a>
            <a href={`/${slug}`} className="mt-2 flex h-12 items-center justify-center text-[15px] text-sub">Open in the browser</a>
          </>
        )}
      </div>
    </main>
  );
}
