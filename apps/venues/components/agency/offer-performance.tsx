"use client";
/**
 * CP-333 · Desk → Offers → Automated → Performance (venues).
 *
 * What one automated offer did: notified → opened in the app → redeemed at the counter, and who.
 * Read from medspa_offer_performance, which works for any business (managers + Atlas admins); its
 * shop-sales figures are med spa only, so they aren't shown here.
 *
 * Holiday (date) offers are published to every member at once instead of saved per guest, so
 * there is no per-guest funnel for them: the panel says that rather than showing zeros.
 */
import { useEffect, useState } from "react";
import { Bell, CheckCircle2, Gift, History, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Perf = {
  sent: number; opened: number; redeemed: number; points_bonus: boolean; last_sent_at: string | null;
  history: { who: string; sent_at: string; opened_at: string | null; redeemed_at: string | null }[];
};
const EMPTY: Perf = { sent: 0, opened: 0, redeemed: 0, points_bonus: false, last_sent_at: null, history: [] };

const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

export function OfferPerformance({ businessId, brand, configId, title, broadcast, lastSentAt, onClose }: {
  businessId: string; brand: string; configId: string | null; title: string;
  /** A holiday offer: one notification to every member. */
  broadcast: boolean; lastSentAt: string | null; onClose: () => void;
}) {
  const [d, setD] = useState<Perf | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    if (!configId || broadcast) { setD(EMPTY); return; }
    createClient().rpc("medspa_offer_performance", { p_business_id: businessId, p_config_id: configId }).then(({ data, error }) => {
      if (off) return;
      if (error) setErr(error.code === "42501" ? "Only managers can see offer results." : "Couldn't load the results. Please try again.");
      else setD({ ...EMPTY, ...(data as Partial<Perf>) });
    });
    return () => { off = true; };
  }, [businessId, configId, broadcast]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const last = d?.last_sent_at ?? lastSentAt;
  const stages = d ? [
    { n: d.sent, label: "notified", Icon: Bell, w: 100, a: 16 },
    { n: d.opened, label: "opened it", Icon: Gift, w: 84, a: 42 },
    ...(d.points_bonus ? [] : [{ n: d.redeemed, label: "redeemed", Icon: CheckCircle2, w: 68, a: 100 }]),
  ] : [];

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-zinc-950/45 p-3 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${title} performance`} className="w-full max-w-[640px] rounded-[26px] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[19px] font-semibold text-zinc-900">Performance</h3>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[13.5px]">
              <span className="font-semibold text-zinc-900">{title}</span>
              {last && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11.5px] text-zinc-600">Last sent {when(last)}</span>}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-zinc-100 hover:bg-zinc-200"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-4 space-y-3">
          {err && <p className="rounded-xl bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700">{err}</p>}
          {!d && !err && <div className="h-56 animate-pulse rounded-[18px] bg-zinc-100" />}
          {d && d.sent === 0 && (
            <p className="rounded-[18px] bg-zinc-50 px-5 py-10 text-center text-[14px] text-zinc-600">
              {broadcast
                ? lastSentAt
                  ? "This one goes to every member at once, so results aren't tracked guest by guest."
                  : "Not sent yet. Around its date, every member gets one notification."
                : "Nothing sent yet. Results show up here once this offer reaches its first guest."}
            </p>
          )}
          {d && d.sent > 0 && <>
            <section className="rounded-[18px] bg-zinc-50 p-4">
              <p className="text-[13px] font-semibold text-zinc-900">Overview</p>
              <ol className="mt-3 flex flex-col items-center gap-1.5" aria-label="Offer funnel">
                {stages.map((s, i) => (
                  <li key={s.label} style={{ width: `${s.w}%`, background: `color-mix(in srgb, ${brand} ${s.a}%, white)`, clipPath: "polygon(0 0, 100% 0, 96% 100%, 4% 100%)" }}
                    className={cn("flex h-11 items-center justify-center gap-1.5 text-[13.5px] font-semibold", s.a === 100 ? "text-white" : "text-zinc-900")}>
                    <s.Icon className="h-4 w-4" strokeWidth={2.2} aria-hidden />
                    <span className="tabular-nums">{s.n.toLocaleString("en-US")}</span>
                    <span className="font-medium">{s.label}</span>
                    {i > 0 && <span className="ml-1 text-[12px] font-medium tabular-nums">{Math.round((s.n / d.sent) * 100)}%</span>}
                  </li>
                ))}
              </ol>
              {d.points_bonus && <p className="mt-3 text-[12px] text-zinc-600">Bonus points are added automatically, so there&apos;s nothing to redeem.</p>}
            </section>
            <section className="rounded-[18px] border border-zinc-200 p-3">
              <p className="flex items-center gap-1.5 px-1 text-[13.5px] font-semibold text-zinc-900"><History className="h-4 w-4" aria-hidden />Recent guests</p>
              {d.history.length === 0
                ? <p className="px-2 py-6 text-center text-[13px] text-zinc-600">No one has opened it yet.</p>
                : <ul className="mt-2 max-h-[320px] space-y-1 overflow-y-auto">
                  {d.history.map((h, i) => (
                    <li key={`${h.who}-${i}`} className="flex items-center gap-3 rounded-[10px] bg-zinc-50 px-3 py-2 text-[13px]">
                      <span className="min-w-0 flex-1 truncate font-medium text-zinc-900">{h.who}</span>
                      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", h.redeemed_at ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-zinc-600 ring-zinc-200")}>{h.redeemed_at ? "Redeemed" : "Opened"}</span>
                      <span className="w-[122px] shrink-0 text-right text-zinc-600 tabular-nums">{when(h.redeemed_at ?? h.opened_at ?? h.sent_at)}</span>
                    </li>
                  ))}
                </ul>}
            </section>
          </>}
        </div>
      </div>
    </div>
  );
}
