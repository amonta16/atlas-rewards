"use client";
/** CP-342 · "Save" on treatments and shop items. Saved things show on Profile. Guests are asked to sign in first. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@atlas/core/supabase/client";
import { DEMO_SAVES_COOKIE, readDemoSaves, SAVE_KEY } from "@/lib/save-keys";
import { useGate } from "./gate";
import { GlideTabLink } from "./glide";
import { IcHeart } from "./icons";
import { Portal } from "./portal";

function saveDemo(slug: string, key: string, on: boolean) {
  const all = readDemoSaves(document.cookie.split("; ").find((c) => c.startsWith(`${DEMO_SAVES_COOKIE}=`))?.slice(DEMO_SAVES_COOKIE.length + 1));
  all[slug] = [...(on ? [key] : []), ...(all[slug] ?? []).filter((k) => k !== key)].slice(0, 30);
  document.cookie = `${DEMO_SAVES_COOKIE}=${encodeURIComponent(JSON.stringify(all))}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`;
}

export function SaveButton({ slug, clinicId, itemKey, name, saved, label, className = "" }: {
  slug: string; clinicId: string; itemKey: string; name: string; saved: boolean;
  /** Show the word next to the heart (detail screens); cards show the heart alone. */
  label?: boolean; className?: string;
}) {
  const { require } = useGate();
  const router = useRouter();
  const [on, setOn] = useState(saved);
  const [note, setNote] = useState<"saved" | "removed" | "error" | null>(null);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  useEffect(() => { if (!busy.current) setOn(saved); }, [saved]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), note === "error" ? 4000 : 2600); return () => clearTimeout(t); }, [note]);
  if (!SAVE_KEY.test(itemKey)) return null;

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    const next = !on;
    setOn(next); setNote(null);
    try {
      if (clinicId === "example") saveDemo(slug, itemKey, next);
      else {
        const { error } = await createClient().rpc("medspa_set_saved", { p_business_id: clinicId, p_item_key: itemKey, p_saved: next });
        if (error) throw new Error(/up to 100/.test(error.message) ? error.message : "That didn't save. Please try again.");
      }
      setNote(next ? "saved" : "removed");
      router.refresh(); // Profile's Saved row reads it on the server
    } catch (e) {
      setOn(!next); setMessage(e instanceof Error ? e.message : "That didn't save. Please try again."); setNote("error");
    }
    busy.current = false;
  }

  return (
    <>
      <button type="button" aria-pressed={on} aria-label={on ? `${name} is saved. Remove it` : `Save ${name}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); require(toggle); }}
        className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-white/95 text-ink shadow-card transition active:scale-95 ${label ? "px-4 text-[15.5px] font-semibold" : "w-11"} ${className}`}>
        <IcHeart className={`h-5 w-5 ${on ? "fill-current text-brand" : ""}`} />{label && (on ? "Saved" : "Save")}
      </button>
      {note && (
        <Portal>
          <div role="status" className="pointer-events-none fixed inset-x-0 z-[65] mx-auto flex max-w-md justify-center px-4" style={{ bottom: "calc(var(--bar) + 1.2rem + env(safe-area-inset-bottom, 0px))" }}>
            <div className="pointer-events-auto flex min-h-12 animate-rise items-center gap-3 rounded-full bg-ink px-5 py-2 text-[16px] font-medium text-white shadow-2xl">
              {note === "saved" ? <>Saved to your Profile<GlideTabLink href={`/${slug}/profile?tab=saved`} className="-mr-2 grid h-9 place-items-center px-2 font-semibold underline underline-offset-2">View</GlideTabLink></> : note === "removed" ? "Removed from Saved" : message}
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
