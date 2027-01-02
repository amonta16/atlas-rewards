import Link from "next/link";
import { getClinic, skinScanOn, type Clinic } from "@/lib/clinic";
import { getPatient, type Patient } from "@/lib/patient";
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
import { GlideLink, GlideTabLink } from "@/components/glide";
import { getReminders } from "@/lib/care";
import { getSaved, savedItems } from "@/lib/saves";
import { getPurchases } from "@/lib/orders";
import { getVouchers } from "@/lib/vouchers";
import { getSavedGifts } from "@/lib/gifts";
import { GiftRow } from "@/components/gift-code";
import { VoucherRow } from "@/components/redeem-button";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });

/** "Sofia Reyes" → "SR". */
const initials = (name: string | null) => { const w = (name ?? "").trim().split(/\s+/).filter(Boolean); return [w[0], w.length > 1 ? w[w.length - 1] : ""].map((x) => Array.from(x ?? "")[0] ?? "").join("").toUpperCase(); };

const SITE = "https://www.atlas-engine.app";
const LIST = "divide-y divide-line overflow-hidden rounded-card bg-white shadow-card";

/** CP-350: three tabs, like the Shop. What's current, what they saved, and everything about the account. */
const TABS = [{ id: "care", label: "My care" }, { id: "saved", label: "Saved" }, { id: "settings", label: "Settings" }] as const;

export default async function Profile({ params, searchParams }: { params: { clinic: string }; searchParams: { tab?: string; membership?: string; demo?: string; code?: string } }) {
  const clinic = (await getClinic(params.clinic))!;
  const patient = await getPatient(clinic);
  const base = `/${clinic.slug}`;
  const justJoined = searchParams.membership === "success";
  const tab = justJoined || searchParams.code ? "care" : TABS.find((t) => t.id === searchParams.tab)?.id ?? "care";
  const needsEmail = patient.signedIn && !patient.email;

  return (
    <>
      <TopBar slug={clinic.slug} title="Profile" />
      <nav aria-label="Profile" data-glide-tabs className="glide-subtabs sticky z-20 grid grid-cols-3 border-b border-line bg-white" style={{ top: "calc(60px + env(safe-area-inset-top, 0px))" }}>
        {TABS.map((t) => (
          <GlideTabLink key={t.id} href={`${base}/profile?tab=${t.id}`} replace scroll={false} aria-current={tab === t.id ? "page" : undefined}
            className={`relative py-4 text-center text-[15.5px] ${tab === t.id ? "font-semibold text-ink" : "text-sub"}`}>
            {t.label}
            {t.id === "settings" && needsEmail && tab !== "settings" && <span className="ml-1.5 inline-block h-[7px] w-[7px] rounded-full bg-ink align-middle"><span className="sr-only">add your email</span></span>}
            {tab === t.id && <span className="absolute inset-x-0 bottom-[-1px] h-[2.5px] bg-ink" />}
          </GlideTabLink>
        ))}
      </nav>
      <div className="flow-root bg-page" style={{ minHeight: "calc(100dvh - 7rem)", marginBottom: "calc(-1 * (var(--bar-room) + env(safe-area-inset-bottom, 0px)))", paddingBottom: "calc(var(--bar-room) + 1.5rem + env(safe-area-inset-bottom, 0px))" }}>
        {tab === "care" && <Care clinic={clinic} patient={patient} base={base} justJoined={justJoined} demo={!!searchParams.demo} code={!!searchParams.code} />}
        {tab === "saved" && <Saved clinic={clinic} patient={patient} base={base} />}
        {tab === "settings" && <Settings clinic={clinic} patient={patient} base={base} />}
      </div>
    </>
  );
}

/** What's current: their code, what's due, and everything ready to use. */
async function Care({ clinic, patient, base, justJoined, demo, code }: { clinic: Clinic; patient: Patient; base: string; justJoined: boolean; demo: boolean; code: boolean }) {
  // CP-341: paid but not marked yet. Apply it, and re-check until the membership shows.
  const waiting = justJoined && !demo && patient.signedIn && !patient.isMember;
  if (waiting) await confirmPayments(clinic);
  const [reminders, purchases, vouchers, gifts] = patient.signedIn
    ? await Promise.all([getReminders(clinic, patient), getPurchases(clinic), getVouchers(clinic), getSavedGifts(clinic)])
    : [[], [], [], []];
  const packages = purchases.filter((o) => o.kind === "package" && (o.status === "paid" || o.status === "fulfilled") && (o.sessions_total ?? 0) > o.sessions_used);
  const plan = patient.isMember ? clinic.plans.find((p) => p.name === patient.planName) ?? null : null;
  const perks = plan?.benefits.slice(0, 2).join(" · ") ?? "";

  return (
    <>
      {waiting && <OrderWatcher />}
      {justJoined && (
        <section className="mx-5 mt-3 flex gap-3 rounded-card bg-ink p-5 text-white shadow-card">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15"><IcCheck className="h-5 w-5" /></span>
          <div>
            <p className="text-[18.5px] font-semibold">Welcome to the membership!</p>
            <p className="mt-1 text-[15.5px] leading-snug text-white/75">
              {demo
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
        <section className="px-5 pt-5">
          <div className="flex items-center gap-4 px-1">
            <span aria-hidden className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full bg-[#E9EBED] text-[27px] font-semibold tracking-[-0.01em] text-ink">{initials(patient.fullName) || <IcUser className="h-8 w-8" />}</span>
            <div className="min-w-0">
              <h2 className="line-clamp-2 break-words text-[25px] font-semibold leading-[1.12] tracking-[-0.02em]">{patient.fullName ?? "Your account"}</h2>
              <p className="mt-1 text-[16px] leading-snug text-sub">
                {patient.isMember ? `${patient.planName ?? "Member"}${patient.memberSince ? ` since ${new Date(patient.memberSince).toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : ""}` : `Patient at ${clinic.name}`}
              </p>
            </div>
          </div>
          {patient.memberCode
            ? <CheckinCode variant="pass" code={patient.memberCode} name={patient.fullName} clinic={clinic.name} points={clinic.visitPoints} startOpen={code} />
            : <p className="mt-5 rounded-card bg-white p-4 text-[16px] leading-snug text-sub shadow-card">Your check-in code is almost ready. Pull down to refresh.</p>}
        </section>
      ) : (
        <SignIn clinic={clinic.name} href={`${base}/login?next=${base}/profile${code ? "%3Fcode%3D1" : ""}`}
          body={code ? "Your check-in code is here once you sign in. The front desk scans it when you arrive." : "Your check-in code, rewards and visit reminders all live here."} />
      )}

      {reminders.length > 0 && (
        <Block title={reminders.some((r) => r.due) ? "Reminders" : "Your last visit"}>
          <div className="space-y-3">
            {reminders.map((next) => (
          <div key={next.treatmentId} className="flex items-center gap-3.5 rounded-card bg-white p-3.5 shadow-card">
            <span className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[12px] bg-tint">
              {next.treatment?.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={optimizedUrl(next.treatment.image_url, 180)} alt="" className="h-full w-full object-cover" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold leading-snug">{!next.due ? next.name : next.overdue ? `Time for your next ${next.name}` : `${next.name} is due around ${day(next.due)}`}</p>
              <p className="mt-0.5 text-[15px] text-sub">Last visit {day(next.lastVisit)}{next.provider ? ` with ${next.provider}` : ""}</p>
            </div>
            <ActionButton label={next.due ? "Book" : "Book again"} className="h-11 shrink-0 rounded-full bg-ink px-5 text-[15.5px] font-semibold text-white transition active:scale-95"
              options={bookFor(clinic, next.treatmentId, `Hi {practice}! I'd like to book my next ${next.name}.`)}
              sheet={{ title: `Book ${next.name}`, body: `Your last visit was ${day(next.lastVisit)}.` }} />
          </div>
            ))}
          </div>
        </Block>
      )}

      {patient.signedIn && (
        <Block title="Active rewards">
          <div className="space-y-3">
            {gifts.map((g) => <GiftRow key={g.saved_id} title={g.gift_reward_name ?? g.title} code={g.redeem_code} expiresAt={g.expires_at} />)}
            {vouchers.map((v) => <VoucherRow key={v.id} reward={v.reward_name} code={v.code} expiresAt={v.expires_at} />)}
            {vouchers.length + gifts.length === 0 && (
              <ul className={LIST}><Row href={`${base}/rewards`} Icon={IcGift} label="No active rewards yet" sub={`You have ${patient.points.toLocaleString("en-US")} points to spend`} /></ul>
            )}
          </div>
        </Block>
      )}

      {(packages.length > 0 || patient.isMember) && (
        <Block title="Packages and membership">
          <ul className={LIST}>
            {packages.map((o) => {
              const left = (o.sessions_total ?? 0) - o.sessions_used;
              return (
                <li key={o.id} className="flex items-center gap-3.5 px-5 py-3.5">
                  <IcSpark className="h-5 w-5 shrink-0 text-sub" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-medium leading-snug">{o.item_name}</span>
                    <span className="block text-[14.5px] text-sub">{left} of {o.sessions_total} {o.sessions_total === 1 ? "session" : "sessions"} left</span>
                  </span>
                  <ActionButton label="Book" className="h-11 shrink-0 rounded-full bg-page px-5 text-[15.5px] font-semibold transition active:scale-95"
                    options={bookFor(clinic, o.treatment_id, `Hi {practice}! I bought ${o.item_name} in the app and I'd like to book a session.`)}
                    sheet={{ title: "Book your next session", body: `${o.item_name}: ${left} of ${o.sessions_total} left.` }} />
                </li>
              );
            })}
            {patient.isMember && <Row href={plan ? `${base}/shop/membership/${plan.id}` : `${base}/shop?tab=memberships`} Icon={IcCrown} label={patient.planName ?? "Your membership"} sub={perks || "See what's included"} />}
          </ul>
        </Block>
      )}
    </>
  );
}

async function Saved({ clinic, patient, base }: { clinic: Clinic; patient: Patient; base: string }) {
  if (!patient.signedIn) return <SignIn clinic={clinic.name} href={`${base}/login?next=${base}/profile%3Ftab%3Dsaved`} body="Save treatments you like and find them here later." />;
  const keys = await getSaved(clinic);
  const saved = keys ? savedItems(clinic, keys) : [];
  if (!saved.length) return (
    <section className="px-8 pt-16 text-center">
      <span className="mx-auto grid h-[72px] w-[72px] place-items-center rounded-full bg-white shadow-card"><IcHeart className="h-8 w-8" /></span>
      <h2 className="mt-5 text-[22px] font-semibold tracking-[-0.015em]">Nothing saved yet</h2>
      <p className="mx-auto mt-1.5 max-w-[270px] text-[16px] leading-snug text-sub">Tap Save on a treatment you like and it stays here.</p>
      <Link href={`${base}/shop?tab=treatments`} className="btn-ink mt-6">See treatments</Link>
    </section>
  );
  return (
    <div data-glide-list className="grid grid-cols-2 gap-x-3 gap-y-4 px-5 pt-5">
      {saved.map((s) => (
        <GlideLink key={s.key} glideKey={s.key} href={s.href} className="min-w-0 overflow-hidden rounded-card bg-white shadow-card">
          <div data-glide="media" className="aspect-square overflow-hidden bg-tint">
            {s.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={optimizedUrl(s.image, 420)} alt="" className="h-full w-full object-cover" loading="lazy" />
            )}
          </div>
          <div className="px-3.5 pb-4 pt-3">
            <p data-glide="title" className="line-clamp-2 w-fit text-[16px] font-medium leading-snug">{s.name}</p>
            <p className="mt-1 text-[15px] text-sub">{s.price}</p>
          </div>
        </GlideLink>
      ))}
    </div>
  );
}

/** Account, notifications, the clinic, and the legal pages. Guests get the parts that work without an account. */
async function Settings({ clinic, patient, base }: { clinic: Clinic; patient: Patient; base: string }) {
  const staff = patient.signedIn ? await getStaff(clinic).catch(() => null) : null;
  const isStaff = !!staff && typeof staff === "object";
  const example = clinic.isExample && clinic.id === "example";
  return (
    <>
      {/* CP-272: patients without an email (joined before sign-up asked for it) can add one here */}
      {patient.signedIn && !patient.email && <div className="pt-2"><AddEmail clinicName={clinic.name} demo={example} /></div>}
      {patient.signedIn ? (
        <Block title="Account">
          <ul className={LIST}>
        {patient.signedIn && (patient.phone || patient.email) && (
          <li className="flex items-center gap-3.5 px-5 py-3.5">
            <IcUser className="h-5 w-5 shrink-0 text-sub" />
            <span className="min-w-0 flex-1">
              {patient.phone && <span className="block text-[17px] font-medium">{formatPhone(patient.phone)}</span>}
              {patient.email && <span className={`block truncate ${patient.phone ? "text-[14.5px] text-sub" : "text-[17px] font-medium"}`}>{patient.email}</span>}
            </span>
          </li>
        )}
        {!patient.isMember && clinic.plans.length > 0 && <Row href={`${base}/shop?tab=memberships`} Icon={IcCrown} label="Become a member" />}
        {patient.isMember && !clinic.isExample && (
          <ManageMembershipRow slug={clinic.slug} phone={clinic.phone}>
            <IcCrown className="h-5 w-5 text-sub" />
            <span className="flex-1 text-[17px] font-medium">Manage membership</span>
            <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
          </ManageMembershipRow>
        )}
        {patient.signedIn && clinic.cfg.shop.enabled && <Row href={`${base}/orders`} Icon={IcBag} label="My purchases" />}
        <NotifyRow clinicId={clinic.id} clinicName={clinic.name} demo={example} />
          </ul>
        </Block>
      ) : <SignIn clinic={clinic.name} href={`${base}/login?next=${base}/profile%3Ftab%3Dsettings`} body="Earn points every visit, save treatments you like and book in seconds." />}
      <Block title="Clinic">
        <ul className={LIST}>
        {clinic.phone && <Row href={`tel:${clinic.phone}`} Icon={IcPhone} label={`Call ${clinic.name}`} />}
        <Row href="/find?change=1" Icon={IcSwap} label="Change location" />
        {isStaff && <Row href={`${base}/desk`} Icon={IcQr} label="Open the front desk" />}
        </ul>
      </Block>
      {patient.signedIn && (
        <ul className={`${LIST} mx-5 mt-7`}>
          <Row href="/auth/signout" Icon={IcOut} label="Sign out" prefetch={false} />
          <DeleteAccountRow demo={example} />
        </ul>
      )}
      <div className="mx-6 mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[14.5px] text-sub">
        <a href={`${SITE}/legal/terms`} target="_blank" rel="noopener noreferrer">Terms of Service</a>
        <a href={`${SITE}/legal/privacy`} target="_blank" rel="noopener noreferrer">Privacy Policy</a>
        {skinScanOn(clinic) && <a href={`${SITE}/legal/ai-skin-scan`} target="_blank" rel="noopener noreferrer">AI skin scan notice</a>}
        <a href={`${SITE}/legal/health-data`} target="_blank" rel="noopener noreferrer">Consumer health data</a>
        <a href={`${SITE}/legal/california`} target="_blank" rel="noopener noreferrer">California notice</a>
        <a href={`${SITE}/legal/accessibility`} target="_blank" rel="noopener noreferrer">Accessibility</a>
      </div>
      <p className="mx-6 mt-6 text-[13.5px] text-faint">Powered by Atlas</p>
    </>
  );
}

function SignIn({ clinic, body, href }: { clinic: string; body: string; href: string }) {
  return (
    <section className="mx-5 mt-5 rounded-card bg-white p-5 shadow-card">
      <p className="text-[24px] font-semibold leading-tight">Sign in to {clinic}</p>
      <p className="mt-1.5 text-[16px] leading-snug text-sub">{body}</p>
      <Link href={href} className="btn-ink mt-4">Sign up or log in</Link>
    </section>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 px-5">
      <h2 className="mb-3 px-1 text-[22px] font-semibold tracking-[-0.015em]">{title}</h2>
      {children}
    </section>
  );
}

function Row({ href, Icon, label, sub, prefetch }: { href: string; Icon: typeof IcUser; label: string; sub?: string; prefetch?: boolean }) {
  return (
    <li>
      <Link href={href} prefetch={prefetch} className="flex items-center gap-3.5 px-5 py-4">
        <Icon className="h-5 w-5 shrink-0 text-sub" />
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-medium">{label}</span>
          {sub && <span className="block truncate text-[14.5px] text-sub">{sub}</span>}
        </span>
        <IcNext className="h-4 w-4 text-faint" strokeWidth={2.2} />
      </Link>
    </li>
  );
}
