"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * "Skip to content" — the first thing a keyboard user reaches on every page
 * (WCAG 2.4.1). Hidden until focused (styles: .skip-link in globals.css).
 * Targets #main; on mount, if the page has no #main, the page's <main> (or
 * its first heading) gets that id, so the link always lands somewhere.
 */
export function SkipLink() {
  const path = usePathname();
  useEffect(() => {
    if (document.getElementById("main")) return;
    const t = document.querySelector<HTMLElement>("main, [role='main'], h1");
    if (!t) return;
    t.id = t.id || "main";
    if (t.id !== "main") return;
    if (!t.hasAttribute("tabindex")) t.setAttribute("tabindex", "-1");
  }, [path]);
  return (
    <a href="#main" className="skip-link">
      Skip to content
    </a>
  );
}
