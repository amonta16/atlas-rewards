import Link from "next/link";
import { getClinic } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";
import { confirmPayments } from "@/lib/payments";
import { getOrderPoints, getPurchases, type Purchase } from "@/lib/orders";
import { EarnedOverlay } from "@/components/earned-overlay";
import { OrderWatcher } from "@/components/order-watcher";
import { priceLabel } from "@/lib/plans";
import { TopBar } from "@/components/chrome";
import { IcBag, IcCheck, IcGift, IcSpark } from "@/components/icons";
import { ActionButton } from "@/components/action-sheet";
import { BookNext } from "@/components/book-next";
import { bookFor } from "@/lib/booking";
import type { BookingOptions } from "@/lib/medspa";

/** My purchases: Shop orders at this clinic, gift card codes and package sessions left. */
export default async function Orders({ params, searchParams }: {
  params: { clinic: string };
  searchParams: { order?: string; paid?: string; reserved?: string; demo?: string; earned?: string };
}) {
  const clinic = (await getClinic(params.clinic))!;
  const base = `/${clinic.slug}`;
  const patient = await getPatient(clinic);
  let all = patient.signedIn ? await getPurchases(clinic) : [];
  if (searchParams.paid && all.some((o) => o.id === searchParams.order && o.status === "pending")) {
    await confirmPayments(clinic);
    all = await getPurchases(clinic);
  }
  // A pending order is a checkout the patient didn't finish, except the one they just paid for (the webhook may be a second behind).
  const list = all.filter((o) => o.status !== "pending" || (o.id === searchParams.order && searchParams.paid));
  const just = list.find((o) => o.id === searchParams.order) ?? null;
  // Points come from the ledger, never from the URL, so this only celebrates what was really added.
  // On a real clinic the webhook can be a second behind the patient: OrderWatcher re-checks until it lands.
  const demo = clinic.isExample && clinic.id === "example";
  const earned = !searchParams.paid || !just ? 0 : demo ? Math.floor(Number(searchParams.earned)) || 0 : await getOrderPoints(just.id);
  const waiting = !demo && !!searchParams.paid && !!just && earned === 0 && (just.status === "pending" || (just.kind !== "gift_card" && clinic.pointsPerDollar > 0));
  const bookSession = (o: Purchase) => bookFor(clinic, o.treatment_id,
    `Hi {practice}! I bought ${o.item_name} in the app and I'd like to book a session.`);

  return (
    <>
      <TopBar slug={clinic.slug} title="My purchases" />
      {earned > 0 && just && <EarnedOverlay points={earned} clinic={clinic.name} href={`${base}/rewards`} onceKey={demo ? undefined : just.id} />}
      {waiting && <OrderWatcher />}
      {searchParams.paid && (
        <Banner title="Thank you for your order!" body={searchParams.demo ? "Demo clinic: no card was charged." : `${clinic.name} has your order. Show this screen at the front desk.`} />
      )}
      {just && just.kind === "package" && (searchParams.paid || searchParams.reserved) && (
        <BookNext title="Book your first session" body={`${just.item_name}: pick a time for session 1 with ${clinic.name}.`} options={bookSession(just)} />
      )}
      {searchParams.reserved && (
        <Banner title="Reserved" body={`${clinic.name} will have it ready. Pay at the front desk on your next visit.`} />
      )}

      {!patient.signedIn ? (
        <Empty title="Sign in to see your purchases" body="Packages, skincare and gift cards you buy show up here." href={`${base}/login?next=${base}/orders`} cta="Sign up or log in" />
      ) : list.length === 0 ? (
        <Empty title="No purchases yet" body="Treatment packages, skincare and gift cards you buy show up here." href={`${base}/shop?tab=browse`} cta="Browse the shop" />
      ) : (
        <ul data-glide-list className="mx-5 mt-3 space-y-3 pb-4">
          {list.map((o) => <OrderCard key={o.id} o={o} highlight={o.id === searchParams.order} book={o.kind === "package" ? bookSession(o) : null} />)}
        </ul>
      )}
    </>
  );
}

const STATUS: Record<Purchase["status"], { label: string; tone: string }> = {
  pending: { label: "Confirming payment…", tone: "bg-page text-sub" },
  reserved: { label: "Reserved · pay at the desk", tone: "bg-amber-50 text-amber-800" },
  paid: { label: "Paid", tone: "bg-emerald-50 text-emerald-800" },
  fulfilled: { label: "Picked up", tone: "bg-page text-sub" },
  cancelled: { label: "Cancelled", tone: "bg-page text-sub" },
  refunded: { label: "Refunded", tone: "bg-page text-sub" },
};

function OrderCard({ o, highlight, book }: { o: Purchase; highlight: boolean; book: BookingOptions | null }) {
  const s = STATUS[o.status];
  const Icon = o.kind === "gift_card" ? IcGift : o.kind === "package" ? IcSpark : IcBag;
  const paid = o.status === "paid" || o.status === "fulfilled";
  return (
    <li className={`rounded-card bg-white p-4 shadow-card ${highlight ? "ring-2 ring-ink" : ""}`}>
      <div className="flex items-start gap-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-page"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-snug">{o.item_name}{o.quantity > 1 ? ` × ${o.quantity}` : ""}</p>
          <p className="mt-0.5 text-[15px] text-sub">
            {priceLabel(o.amount_cents)} · {new Date(o.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </p>
          <span className={`mt-2 inline-block rounded-full px-2.5 py-1 text-[13.5px] font-semibold ${s.tone}`}>{s.label}</span>
        </div>
      </div>

      {o.kind === "package" && o.sessions_total ? (
        <div className="mt-4 rounded-[14px] bg-page px-5 py-3">
          <div className="flex items-baseline justify-between text-[15.5px]">
            <span className="font-semibold">Sessions left</span>
            <span className="tabular-nums text-sub">{o.sessions_total - o.sessions_used} of {o.sessions_total}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-ink" style={{ width: `${((o.sessions_total - o.sessions_used) / o.sessions_total) * 100}%` }} />
          </div>
          {book && o.sessions_total - o.sessions_used > 0 && (paid || o.status === "reserved") && (
            <ActionButton label="Book a session" options={book} className="btn-ink mt-3 h-11 text-[16.5px]"
              sheet={{ title: "Book a session", body: `${o.item_name} · ${o.sessions_total - o.sessions_used} left` }} />
          )}
        </div>
      ) : null}

      {o.kind === "gift_card" && o.gift_code && (
        paid ? (
          <div className="mt-4 rounded-[14px] bg-ink px-5 py-4 text-white">
            <p className="text-[13.5px] font-semibold uppercase tracking-[0.1em] text-white/60">Gift code{o.recipient_name ? ` for ${o.recipient_name}` : ""}</p>
            <p className="mt-1 font-mono text-[27px] font-semibold tracking-[0.12em]">{o.gift_code}</p>
            {o.gift_balance_cents != null && <p className="mt-1 text-[14.5px] text-white/70">Balance {priceLabel(o.gift_balance_cents)} · show this code at the front desk</p>}
          </div>
        ) : (
          <p className="mt-3 text-[15px] text-sub">Your gift code appears here once it&apos;s paid.</p>
        )
      )}
    </li>
  );
}

function Banner({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-5 mt-3 flex gap-3 rounded-card bg-ink p-5 text-white shadow-card">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15"><IcCheck className="h-5 w-5" /></span>
      <div>
        <p className="text-[18.5px] font-semibold">{title}</p>
        <p className="mt-1 text-[15.5px] leading-snug text-white/75">{body}</p>
      </div>
    </section>
  );
}

function Empty({ title, body, href, cta }: { title: string; body: string; href: string; cta: string }) {
  return (
    <section className="mx-5 mt-3 rounded-card bg-white p-6 text-center shadow-card">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-page"><IcBag className="h-6 w-6" /></span>
      <p className="mt-3 text-[22px] font-semibold">{title}</p>
      <p className="mt-1.5 text-[16px] text-sub">{body}</p>
      <Link href={href} className="btn-ink mt-5">{cta}</Link>
    </section>
  );
}
