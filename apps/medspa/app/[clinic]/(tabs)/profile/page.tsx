import Link from "next/link";
import { getClinic, skinScanOn } from "@/lib/clinic";
import { getPatient } from "@/lib/patient";
import { TopBar } from "@/components/chrome";
import { formatPhone } from "@/lib/format";
import { IcBag, IcCheck, IcCrown, IcGift, IcHeart, IcNext, IcOut, IcPhone, IcQr, IcSpark, IcSwap, IcUser } from "@/components/icons";
import { ManageMembershipRow } from "@/components/subscribe-button";
import { BookNext } from "@/components/book-next";
import { NotifyRow } from "@/components/notifications";
import { CheckinCode } from "@/components/checkin-code";
import { bookFor, planFirstTreatment } from "@/lib/booking";
import { getStaff } from "@/lib/staff";
import { confirmPayments } from "@/lib/payments";
import { OrderWatcher } from "@/components/order-watcher";
import { DeleteAccountRow } from "@/components/delete-account";
import { AddEmail } from "@/components/add-email"; // CP-272
import { optimizedUrl } from "@atlas/core/img";
import { ActionButton } from "@/components/action-sheet";
import { GlideLink } from "@/components/glide";
import { getNextUp } from "@/lib/care";
import { getSaved, savedItems } from "@/lib/saves";
import { getPurchases } from "@/lib/orders";
import { getVouchers } from "@/lib/vouchers";
import { getSavedGifts } from "@/lib/gifts";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });

/** "Sofia Reyes" → "SR". */
const initials = (name: string | null) => { const w = (name ?? "").trim().split(/\s+/).filter(Boolean); return [w[0], w.length > 1 ? w[w.length - 1] : ""].map((x) => Array.from(x ?? "")[0] ?? "").join("").toUpperCase(); };

const SITE = "https://www.atlas-engine.app";

export default async function Profile({ params, searchParams }: { params: { clinic: string }; searchParams: { membership?: string; demo?: string; code?: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const patient = await getPatient(clinic);
  const base = `/${clinic.slug}`;
  const justJoined = searchParams.membership === "success";
  // CP-341: paid but not marked yet. Apply it, and re-check until the membership shows.
  const waiting = justJoined && !searchParams.demo && patient.signedIn && !patient.isMember;
  if (waiting) await confirmPayments(clinic);
  const staff = patient.signedIn ? await getStaff(clinic).catch(() => null) : null;
  const isStaff = !!staff && typeof staff === "object";
  // CP-342: what's theirs at this clinic. Each part shows only when there is something to show.
  const [next, savedKeys, purchases, vouchers, gifts] = patient.signedIn
    ? await Promise.all([getNextUp(clinic, patient), getSaved(clinic), getPurchases(clinic), getVouchers(clinic), getSavedGifts(clinic)])
    : [null, null, [], [], []];
  const saved = savedKeys ? savedItems(clinic, savedKeys) : [];
  const packages = purchases.filter((o) => o.kind === "package" && (o.status === "paid" || o.status === "fulfilled") && (o.sessions_total ?? 0) > o.sessions_used);
  const plan = patient.isMember ? clinic.plans.find((p) => p.name === patient.planName) ?? null : null;
  const perks = plan?.benefits.slice(0, 2).join(" · ") ?? "";
  const rewardsReady = vouchers.length + gifts.length;

  return (
    <>
      <TopBar slug={clinic.slug} title="Profile" />
      {waiting && <OrderWatcher />}
      {justJoined && (
        <section className="mx-4 mt-3 flex gap-3 rounded-card bg-ink p-5 text-white shadow-card">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15"><IcCheck className="h-5 w-5" /></span>
          <div>
            <p className="text-[17px] font-semibold">Welcome to the membership!</p>
            <p className="mt-1 text-[14px] leading-snug text-white/75">
              {searchParams.demo
                ? "Demo clinic: no card was charged."
                : patient.isMember
                  ? `Your payment went through. ${clinic.name} will see you're a member at your next visit.`
                  : "Your payment went through. Your membership will show here in a minute; pull down to refresh."}
            </p>
          </div>
        </section>
      )}
      {justJoined && (
        <BookNext
          title="Book your first visit"
          body={`Your ${patient.planName ?? "membership"} benefits start now. Pick a time with ${clinic.name}.`}
          options={bookFor(clinic, planFirstTreatment(clinic, patient.planName),
            `Hi {practice}! I just joined the ${patient.planName ?? "membership"} in the app and I'd like to book my first visit.`)}
        />
      )}
      {patient.signedIn ? (
        // CP-343: who they are and the code they check in with. Points and the loyalty card live on Rewards only.
        <section className="px-4 pt-4">
          <div className="flex items-center gap-4 px-1">
            <span aria-hidden className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full bg-[var(--p-tint)] text-[24px] font-semibold tracking-[-0.01em] text-[var(--p-ink)]">{initials(patient.fullName) || <IcUser className="h-8 w-8" />}</span>
            <div className="min-w-0">
              <h2 className="line-clamp-2 break-words text-[25px] font-semibold leading-[1.12] tracking-[-0.02em]">{patient.fullName ?? "Your account"}</h2>
              <p className="mt-1 text-[14.5px] leading-snug text-sub">
                {patient.isMember ? `${patient.planName ?? "Member"}${patient.memberSince ? ` since ${new Date(patient.memberSince).toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : ""}` : `Patient at ${clinic.name}`}
              </p>
            </div>
          </div>
          {patient.memberCode
            ? <CheckinCode variant="pass" code={patient.memberCode} name={patient.fullName} clinic={clinic.name} points={clinic.visitPoints} startOpen={!!searchParams.code} />
            : <p className="mt-5 rounded-card bg-white p-4 text-[14.5px] leading-snug text-sub shadow-card">Your check-in code is almost ready. Pull down to refresh.</p>}
        </section>
      ) : (
        <section className="mx-4 mt-3 rounded-card bg-white p-5 shadow-card">
          <p className="text-[21px] font-semibold leading-tight">Sign in to {clinic.name}</p>
          <p className="mt-1.5 text-[14.5px] text-sub">{searchParams.code ? "Your check-in code is here once you sign in. The front desk scans it when you arrive." : "Earn points every visit, save treatments you like and book in seconds."}</p>
          <Link href={`${base}/login?next=${base}/profile${searchParams.code ? "%3Fcode%3D1" : ""}`} className="btn-ink mt-4">Sign up or log in</Link>
        </section>
      )}

      {next && (
        <Block title="Next up">
          <div className="flex items-center gap-3.5 rounded-card bg-white p-3.5 shadow-card">
            <span className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[12px] bg-tint">
              {next.treatment?.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={optimizedUrl(next.treatment.image_url, 180)} alt="" className="h-full w-full object-cover" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold leading-snug">{!next.due ? next.name : next.overdue ? `Time for your next ${next.name}` : `${next.name} is due around ${day(next.due)}`}</p>
              <p className="mt-0.5 text-[13.5px] text-sub">Last visit {day(next.lastVisit)}{next.provider ? ` with ${next.provider}` : ""}</p>
            </div>
            <ActionButton label={next.due ? "Book" : "Book again"} className="h-11 shrink-0 rounded-full bg-ink px-4 text-[14px] font-semibold text-white transition active:scale-95"
              options={bookFor(clinic, next.treatmentId, `Hi {practice}! I'd like to book my next ${next.name}.`)}
              sheet={{ title: `Book ${next.name}`, body: `Your last visit was ${day(next.lastVisit)}.` }} />
          </div>
        </Block>
      )}

      {savedKeys && (saved.length > 0 ? (
        <Block title="Saved">
          <div data-glide-list className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
            {saved.map((s) => (
              <GlideLink key={s.key} glideKey={s.key} href={s.href} className="w-[154px] shrink-0">
                <div data-glide="media" className="aspect-[4/3] overflow-hidden rounded-[12px] bg-tint">
                  {s.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={optimizedUrl(s.image, 360)} alt="" className="h-full w-full object-cover" loading="lazy" />
                  )}
                </div>
                <p data-glide="title" className="mt-2 line-clamp-2 w-fit text-[14px] font-medium leading-snug">{s.name}</p>
                <p className="mt-0.5 text-[13.5px] text-sub">{s.price}</p>
              </GlideLink>
            ))}
          </div>
        </Block>
      ) : (
        <Block title="Saved">
          <Link href={`${base}/shop?tab=treatments`} className="flex items-center gap-3.5 rounded-card bg-white p-4 shadow-card">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-page"><IcHeart className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1 text-[14.5px] leading-snug text-sub">Tap Save on a treatment you like and it stays here.</span>
            <IcNext className="h-4 w-4 shrink-0 text-faint" strokeWidth={2.2} />
          </Link>
        </Block>
      ))}

      {(packages.length > 0 || patient.isMember || rewardsReady > 0) && (
        <Block title="Ready to use">
          <ul className="divide-y divide-line overflow-hidden rounded-card bg-white shadow-card">
            {packages.map((o) => {
              const left = (o.sessions_total ?? 0) - o.sessions_used;
              return (
                <li key={o.id} className="flex items-center gap-3.5 px-4 py-3.5">
                  <IcSpark className="h-5 w-5 shrink-0 text-sub" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-medium leading-snug">{o.item_name}</span>
                    <span className="block text-[13px] text-sub">{left} of {o.sessions_total} {o.sessions_total === 1 ? "session" : "sessions"} left</span>
                  </span>
                  <ActionButton label="Book" className="h-11 shrink-0 rounded-full bg-page px-4 text-[14px] font-semibold transition active:scale-95"
                    options={bookFor(clinic, o.treatment_id, `Hi {practice}! I bought ${o.item_name} in the app and I'd like to book a session.`)}
                    sheet={{ title: "Book your next session", body: `${o.item_name}: ${left} of ${o.sessions_total} left.` }} />
                </li>
              );
            })}
            {patient.isMember && <Row href={plan ? `${base}/shop/membership/${plan.id}` : `${base}/shop?tab=memberships`} Icon={IcCrown} label={patient.planName ?? "Your membership"} sub={perks || "See what's included"} />}
            {rewardsReady > 0 && <Row href={`${base}/rewards`} Icon={IcGift} label={`${rewardsReady} ${rewardsReady === 1 ? "reward" : "rewards"} ready`} sub="Show the code at the front desk" />}
          </ul>
        </Block>
      )}

      {/* CP-272: patients without an email (joined before sign-up asked for it) can add one here */}
      {patient.signedIn && !patient.email && <div className="pt-4"><AddEmail clinicName={clinic.name} demo={clinic.isExample && clinic.id === "example"} /></div>}

      {patient.signedIn && <h2 className="mx-5 mt-7 text-[19px] font-semibold tracking-[-0.015em]">Account</h2>}
      <ul className={`mx-4 divide-y divide-line overflow-hidden rounded-card bg-white shadow-card ${patient.signedIn ? "mt-3" : "mt-4"}`}>
        {patient.signedIn && (patient.phone || patient.email) && (
          <li className="flex items-center gap-3.5 px-4 py-3.5">
            <IcUser className="h-5 w-5 shrink-0 text-sub" />
            <span className="min-w-0 flex-1">
              {patient.phone && <span className="block text-[15.5px] font-medium">{formatPhone(patient.phone)}</span>}
              {patient.email && <span className={`block truncate ${patient.phone ? "text-[13px] text-sub" : "text-[15.5px] font-medium"}`}>{patient.email}</span>}
            </span>
          </li>
        )}
        {!patient.isMember && clinic.plans.length > 0 && <Row href={`${base}/shop?tab=memberships`} Icon={IcCrown} label="Become a member" />}
        {patient.isMember && !clinic.isExample && (
          <ManageMembershipRow slug={clinic.slug} phone={clinic.phone}>
            <IcCrown className="h-5 w-5 text-sub" />
            <span className="flex-1 text-[15.5px] font-medium">Manage membership</span>
            <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
          </ManageMembershipRow>
        )}
        {patient.signedIn && clinic.cfg.shop.enabled && <Row href={`${base}/orders`} Icon={IcBag} label="My purchases" />}
        {patient.signedIn && <NotifyRow clinicId={clinic.id} clinicName={clinic.name} demo={clinic.isExample && clinic.id === "example"} />}
        {isStaff && <Row href={`${base}/desk`} Icon={IcQr} label="Open the front desk" />}
        {clinic.phone && <Row href={`tel:${clinic.phone}`} Icon={IcPhone} label={`Call ${clinic.name}`} />}
        <Row href="/find?change=1" Icon={IcSwap} label="Change location" />
        {patient.signedIn && <Row href="/auth/signout" Icon={IcOut} label="Sign out" prefetch={false} />}
        {patient.signedIn && <DeleteAccountRow demo={clinic.isExample && clinic.id === "example"} />}
      </ul>

      <div className="mx-6 mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-sub">
        <a href={`${SITE}/legal/terms`} target="_blank" rel="noopener noreferrer">Terms of Service</a>
        <a href={`${SITE}/legal/privacy`} target="_blank" rel="noopener noreferrer">Privacy Policy</a>
        {skinScanOn(clinic) && <a href={`${SITE}/legal/ai-skin-scan`} target="_blank" rel="noopener noreferrer">AI skin scan notice</a>}
        <a href={`${SITE}/legal/health-data`} target="_blank" rel="noopener noreferrer">Consumer health data</a>
        <a href={`${SITE}/legal/california`} target="_blank" rel="noopener noreferrer">California notice</a>
        <a href={`${SITE}/legal/accessibility`} target="_blank" rel="noopener noreferrer">Accessibility</a>
      </div>
      <p className="mx-6 mt-6 text-[12px] text-faint">Powered by Atlas</p>
    </>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 px-4">
      <h2 className="mb-3 px-1 text-[19px] font-semibold tracking-[-0.015em]">{title}</h2>
      {children}
    </section>
  );
}

function Row({ href, Icon, label, sub, prefetch }: { href: string; Icon: typeof IcUser; label: string; sub?: string; prefetch?: boolean }) {
  return (
    <li>
      <Link href={href} prefetch={prefetch} className="flex items-center gap-3.5 px-4 py-4">
        <Icon className="h-5 w-5 shrink-0 text-sub" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px] font-medium">{label}</span>
          {sub && <span className="block truncate text-[13px] text-sub">{sub}</span>}
        </span>
        <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
      </Link>
    </li>
  );
}
