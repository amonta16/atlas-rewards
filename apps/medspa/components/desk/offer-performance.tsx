"use client";
/**
 * CP-279 · Desk → App Builder → Automated offers → Performance.
 *
 * What one automated offer did: the funnel every gift runs through (sent to a patient →
 * scratched open in the app → redeemed at the clinic), the shop sales those patients made
 * after opening it, and who they were. Read from medspa_offer_performance: a patient's
 * gift is one customer_saved_offers row, so "sent" counts patients reached.
 */
import { useEffect, useState } from "react";
import type { DeskApi, OfferPerformance as Perf } from "@/lib/desk-api";
import { Modal } from "./ui";
import { IcBell, IcCard, IcCheck, IcGift, IcSpark } from "../icons";

const usd = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};
// funnel bands narrow from the top; the brand colour deepens as patients get closer to buying
const BAND = [{ w: 100, a: 0.16 }, { w: 82, a: 0.45 }, { w: 64, a: 1 }];

export function OfferPerformance({ api, configId, title, onClose }: { api: DeskApi; configId: string | null; title: string; onClose: () => void }) {
  const [d, setD] = useState<Perf | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    // an offer that was never turned on has nothing sent yet, so there's nothing to fetch
    if (!configId) { setD({ sent: 0, opened: 0, redeemed: 0, sales_cents: 0, sales_count: 0, points_bonus: false, last_sent_at: null, history: [] }); return; }
    api.offerPerformance(configId).then((r) => { if (!off) setD(r); }).catch((e) => { if (!off) setErr((e as Error).message); });
    return () => { off = true; };
  }, [api, configId]);

  const stages = d ? [
    { n: d.sent, label: "patients reached", Icon: IcBell },
    { n: d.opened, label: "scratched to reveal", Icon: IcSpark },
    ...(d.points_bonus ? [] : [{ n: d.redeemed, label: "redeemed", Icon: IcCheck }]),
  ] : [];

  return (
    <Modal wide title="Performance" onClose={onClose}>
      <div className="-mt-2 space-y-3">
        <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-sub">
          <span className="font-semibold text-ink">{title}</span>
          {d?.last_sent_at && <span className="rounded-full bg-page px-2 py-0.5 text-[11.5px]">Last sent {when(d.last_sent_at)}</span>}
        </p>
        {err && <p className="rounded-[12px] bg-red-50 px-4 py-3 text-[13.5px] text-red-600">{err}</p>}
        {!d && !err && <div className="h-56 animate-pulse rounded-[18px] bg-page" />}
        {d && d.sent === 0 && (
          <p className="rounded-[18px] bg-[#F7F8F8] px-5 py-10 text-center text-[14px] text-sub">
            Nothing sent yet. Results show up here once this offer reaches its first patient.
          </p>
        )}
        {d && d.sent > 0 && <>
          {/* Overview: the funnel + sales */}
          <section className="rounded-[18px] bg-[#F7F8F8] p-4">
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Overview</p>
            <div className="mt-3 grid items-center gap-4 sm:grid-cols-[1fr_176px]">
              <ol className="flex flex-col items-center gap-1.5" aria-label="Offer funnel">
                {stages.map((s, i) => (
                  <li key={s.label} style={{ width: `${BAND[i].w}%`, background: `rgb(var(--p-rgb) / ${BAND[i].a})`, clipPath: "polygon(0 0, 100% 0, 96% 100%, 4% 100%)" }}
                    className={`flex h-11 items-center justify-center gap-1.5 text-[13.5px] font-semibold ${BAND[i].a > 0.5 ? "text-white" : "text-ink"}`}>
                    <s.Icon className="h-4 w-4" strokeWidth={2.2} />
                    <span className="tabular-nums">{s.n.toLocaleString("en-US")}</span>
                    <span className="font-medium">{s.label}</span>
                    {i > 0 && <span className={`ml-1 text-[11.5px] font-medium ${BAND[i].a > 0.5 ? "text-white/75" : "text-sub"}`}>{Math.round((s.n / d.sent) * 100)}%</span>}
                  </li>
                ))}
              </ol>
              <div className="rounded-[14px] bg-white p-4 text-center shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]">
                <p className="text-[12px] font-medium text-sub">Shop sales after opening</p>
                <p className="mt-1 text-[30px] font-semibold leading-none tracking-[-0.02em] text-brand tabular-nums">{usd(d.sales_cents)}</p>
                <p className="mt-2 text-[12px] text-sub">
                  {d.sales_count} {d.sales_count === 1 ? "purchase" : "purchases"}{d.sales_count > 0 ? ` · ${usd(d.sales_cents / d.sales_count)} avg.` : ""}
                </p>
              </div>
            </div>
            <p className="mt-3 text-[11.5px] text-faint">
              Sales count paid app orders a patient made within 7 days of opening this gift.{d.points_bonus ? " Points bonuses are credited automatically, so there's nothing to redeem." : ""}
            </p>
          </section>

          {/* CP-336: which of the two gifts patients keep */}
          {!!d.choices?.length && (
            <section className="rounded-[18px] border border-line p-4">
              <p className="flex items-center gap-1.5 text-[13.5px] font-semibold"><IcGift className="h-4 w-4" />Which gift they picked</p>
              <ul className="mt-3 space-y-3">
                {d.choices.map((c) => {
                  const all = d.choices!.reduce((a, x) => a + x.picked, 0);
                  const pct = all ? Math.round((c.picked / all) * 100) : 0;
                  return (
                    <li key={c.label}>
                      <div className="flex items-baseline justify-between gap-3 text-[13.5px]"><span className="truncate font-medium">{c.label}</span><span className="shrink-0 tabular-nums text-sub">{c.picked} picked · {c.redeemed} redeemed</span></div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* History: who opened it, redeemed it, bought */}
          <section className="rounded-[18px] border border-line p-3">
            <p className="flex items-center gap-1.5 px-1 text-[13.5px] font-semibold"><IcCard className="h-4 w-4" />History</p>
            {d.history.length === 0
              ? <p className="px-2 py-6 text-center text-[13px] text-sub">No one has opened it yet.</p>
              : <>
                <div className="mt-2 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_88px] gap-3 px-2 text-[11.5px] text-faint"><span>Patient</span><span>Date</span><span className="text-right">Bought</span></div>
                <ul className="mt-1 space-y-1">
                  {d.history.map((h, i) => {
                    const spent = h.orders.reduce((a, o) => a + o.amount_cents, 0);
                    const first = h.orders[0];
                    return (
                      <li key={`${h.who}-${i}`} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_88px] items-center gap-3 rounded-[10px] bg-[#F7F8F8] px-2 py-2 text-[13px]">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5"><span className="truncate font-medium">{h.who}</span>
                            <span className={`shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-semibold ${h.redeemed_at ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-white text-sub ring-1 ring-line"}`}>{h.redeemed_at ? "Redeemed" : "Opened"}</span>
                          </span>
                          {h.gift && <span className="block truncate text-[11.5px] text-sub">Picked {h.gift}</span>}
                          {first && <span className="block truncate text-[11.5px] text-sub">{first.item}{h.orders.length > 1 ? ` + ${h.orders.length - 1} more` : ""}{first.pay_method ? ` · ${first.pay_method}` : ""}</span>}
                        </span>
                        <span className="truncate text-sub">{when(h.redeemed_at ?? h.opened_at ?? h.sent_at)}</span>
                        <span className={`text-right font-semibold tabular-nums ${spent ? "" : "text-faint"}`}>{spent ? usd(spent) : "-"}</span>
                      </li>
                    );
                  })}
                </ul>
              </>}
          </section>
        </>}
      </div>
    </Modal>
  );
}
