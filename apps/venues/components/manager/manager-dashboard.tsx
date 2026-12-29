"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { ScanLine, UserSearch, History, LogOut, Tag, Newspaper, Home, Check, Shield, Lightbulb, Bell, Megaphone } from "lucide-react";
// CP-148: needs-action counts (review/follow requests, booking requests,
// pending passes) for the sidebar badges + bell.
import { useDeskActions } from "@/lib/use-desk-actions";
// CP-167: one realtime feed + visible Refresh for the whole desk.
import { DeskLiveProvider, DeskRefreshButton, useDeskLive } from "@/lib/desk-live";
import { ManagerTutorial, useTutorialAutoOpen } from "@/components/manager/manager-tutorial";
// CP-37.18 — Install-app affordance for managers + front-desk.
import { ManagerPwaInstall } from "@/components/manager/manager-pwa-install";
// CP-37.19 — discovery QR. Same component the agency settings uses,
// surfaced on the front-desk so staff can print/show it to walk-ins.
import { BusinessDiscoveryQR } from "@/components/agency/business-discovery-qr";
// CP-186: med spa desk — due-patient list + "who's due" card.
import { DueTodayCard, DuePatientsPanel, ShopOrdersPanel } from "@/components/manager/medspa-desk";
import { useRouter, usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { QrScanner } from "@/components/manager/qr-scanner";
import { AwardPointsPanel } from "@/components/manager/award-points-panel";
import { RedemptionFulfillPanel, type RedemptionLookup } from "@/components/manager/redemption-fulfill-panel";
// CP-180: scanned gift code → full "deliver this" screen (was a bare confirm()).
import { GiftFulfillPanel, type GiftLookup } from "@/components/manager/gift-fulfill-panel";
import { ReviewQueue } from "@/components/manager/review-queue";
import { PendingMembershipsQueue } from "@/components/manager/pending-memberships-queue";
import { ManagerOffersPreview } from "@/components/manager/manager-offers-preview";
import { ScannerListener } from "@/components/manager/scanner-listener";
import { CustomerSearch } from "@/components/manager/customer-search";
import { DailyRecapCard } from "@/components/manager/daily-recap-card";
// CP-86: manager-only announcement composer (customer-facing banner + push).
import { AnnouncementComposer } from "@/components/manager/announcement-composer";
// CP-42 (round 3): AtlasValueStrip moved to InsightsDashboard.
import { TeamMembers } from "@/components/team/team-members";
import { FrontDeskPins } from "@/components/team/front-desk-pins";
// CP-43.2: NotificationSettingsPanel removed from the manager dashboard —
// notification types / diagnostics / send-to-all live in the agency
// settings tab only. The desk stays focused on day-to-day ops.
import { OffersManager } from "@/components/agency/offers-manager";
import { AutomatedOffersManager } from "@/components/agency/automated-offers-manager";
import { NewsManager } from "@/components/agency/news-manager";
// Products manager removed — Atlas is loyalty-only.
// Booking removed — Atlas is loyalty-only.
import { ManagerBilling } from "@/components/manager/manager-billing";
import { InsightsDashboard } from "@/components/manager/insights-dashboard";
import { BusinessInsights } from "@/components/agency/business-insights";
import { MembershipStudio } from "@/components/manager/membership-studio";
import { CreditCard, BarChart3, Crown, Users } from "lucide-react";
import { MembersDirectory } from "@/components/manager/members-directory";
// CP-135: signed-waiver log (staff + manager).
import { WaiverSubmissions } from "@/components/manager/waiver-submissions";
import { FileSignature, CalendarClock } from "lucide-react";
import { GuestAppLink } from "@/components/staff/app-switch";
// CP-147: Booking v2 — schedule + walk-ins + resource set-up.
import { BookingsDesk } from "@/components/manager/bookings-desk";
import { CampaignsStudio } from "@/components/manager/campaigns-studio";
// CP-261: entertainment venues get the live email automations in Campaigns.
import { VenueAutomations } from "@/components/manager/venue-automations";
// CP-208: med spa manager home (Dermis-style overview) + Marketing tab.
import { MedspaOverview } from "@/components/manager/medspa-overview";
import { MedspaMarketing } from "@/components/manager/medspa-marketing";
import { LayoutDashboard, Wrench, FileBarChart } from "lucide-react";
// CP-209: managers set up their own app + the monthly report.
import { MedspaAppBuilder } from "@/components/manager/medspa-app-builder";
import { MonthlyReport } from "@/components/manager/monthly-report";
// CP-210: the marketing tab is "Atlas Engine" with its own mark.
import { AtlasEngineIcon } from "@/components/manager/atlas-engine-icon";
import { bookingEnabled } from "@/lib/booking";
import type { Business } from "@/lib/types/database";

// Booking tab removed — Atlas is loyalty-only.
// CP-36b: Notifications tab removed from manager view. Manual broadcast
// + per-business notification toggles now live in the agency admin's
// business settings (NotificationSettings panel) so the entire
// notification surface is owned by the agency, not the front desk.
type ManagerTab = "desk" | "users" | "bookings" | "offers" | "news" | "campaigns" | "waivers" | "insights" | "billing" | "membership" | "team"
  | "patients" // CP-186: med spa recall list + directory
  | "shop"     // CP-190: med spa shop orders
  | "overview"  // CP-208: med spa manager home (stats + live feed)
  | "builder"   // CP-209: med spa App builder for managers
  | "reports";  // CP-209: monthly report (every niche, managers)

/** Roles returned by public.current_app_role(business_id) — CP-22 SQL. */
type AppRole = "agency_admin" | "business_manager" | "business_staff" | "customer" | null;

/**
 * CP-130: does the typed value look like a phone number rather than a code?
 * Member codes are 6 hex chars (always contain a letter in practice — and a
 * pure 6-digit one is still shorter than any phone). Redemption codes are 7
 * alphanumerics with letters. So: 7+ digits and NO letters = phone.
 */
function isPhoneLike(raw: string): boolean {
  const s = raw.trim();
  if (/[A-Za-z]/.test(s)) return false;
  const digits = s.replace(/\D/g, "");
  return digits.length >= 7;
}

/** (805) 555-0123 for the error copy; leaves non-10-digit strings as-is. */
function formatPhone(digits: string): string {
  const d = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (d.length !== 10) return digits;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

// CP-22: front-desk (business_staff) is locked out of Billing + Insights —
// they don't see the tabs, and the underlying RPCs are RLS-gated on
// is_business_manager() too so a direct API call also returns nothing.
function managerTabsFor(business: Business, role: AppRole): { id: ManagerTab; label: string; icon: React.ReactNode }[] {
  const isManager = role === "business_manager" || role === "agency_admin";
  // CP-186: a med spa desk is a practice desk — Patients (recall list +
  // directory) instead of Users, Consents instead of Waivers, no News.
  if (business.layout_preset === "medspa") {
    const t: { id: ManagerTab; label: string; icon: React.ReactNode }[] = [
      // CP-208: managers land on the Dermis-style Overview; front desk keeps the desk.
      ...(isManager ? [{ id: "overview" as ManagerTab, label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> }] : []),
      { id: "desk",     label: "Front desk", icon: <Home className="h-4 w-4" /> },
      { id: "patients", label: "Patients",   icon: <Users className="h-4 w-4" /> },
      { id: "bookings", label: "Bookings",   icon: <CalendarClock className="h-4 w-4" /> },
      { id: "shop",     label: "Shop",       icon: <Tag className="h-4 w-4" /> },
    ];
    if (isManager) t.push({ id: "insights", label: "Insights", icon: <BarChart3 className="h-4 w-4" /> });
    // CP-209: managers build their own app (treatments, shop, rewards…).
    if (isManager) t.push({ id: "builder",  label: "App builder", icon: <Wrench className="h-4 w-4" /> });
    t.push({ id: "offers",  label: "Offers",   icon: <Tag className="h-4 w-4" /> });
    // CP-208: Campaigns becomes Marketing for med spas (MedspaMarketing below).
    // CP-210: "Atlas Engine" — the marketing engine (always-on + ads).
    if (isManager) t.push({ id: "campaigns", label: "Atlas Engine", icon: <AtlasEngineIcon className="h-4 w-4" /> });
    if (isManager) {
      t.push({ id: "billing",    label: "Billing",    icon: <CreditCard className="h-4 w-4" /> });
      t.push({ id: "membership", label: "Membership", icon: <Crown className="h-4 w-4" /> });
      t.push({ id: "team",       label: "Team",       icon: <Shield className="h-4 w-4" /> });
    }
    return t;
  }
  const tabs: { id: ManagerTab; label: string; icon: React.ReactNode }[] = [
    { id: "desk", label: "Front desk", icon: <Home className="h-4 w-4" /> },
    // CP-48: Users directory — visible to front desk too (support/debug).
    { id: "users", label: "Users", icon: <Users className="h-4 w-4" /> },
  ];
  // CP-147: Bookings — the desk sees it wherever booking is on or the
  // niche books by nature (entertainment / medspa); managers always, so
  // they can set it up.
  const booksByNature = business.layout_preset === "entertainment" || business.layout_preset === "medspa";
  if (isManager || bookingEnabled(business) || booksByNature) {
    tabs.push({ id: "bookings", label: "Bookings", icon: <CalendarClock className="h-4 w-4" /> });
  }
  if (isManager) {
    tabs.push({ id: "insights", label: "Insights", icon: <BarChart3 className="h-4 w-4" /> });
  }
  tabs.push({ id: "offers", label: "Offers", icon: <Tag className="h-4 w-4" /> });
  tabs.push({ id: "news",   label: "News",   icon: <Newspaper className="h-4 w-4" /> });
  // CP-160: Campaigns (email + in-app) — managers only; UI shipped, sending
  // is under construction.
  if (isManager) tabs.push({ id: "campaigns", label: "Campaigns", icon: <Megaphone className="h-4 w-4" /> });
  // CP-135: front desk needs the signed-waiver log to verify a customer.
  tabs.push({ id: "waivers", label: "Waivers", icon: <FileSignature className="h-4 w-4" /> });
  if (isManager) {
    tabs.push({ id: "billing",    label: "Billing",    icon: <CreditCard className="h-4 w-4" /> });
    tabs.push({ id: "membership", label: "Membership", icon: <Crown className="h-4 w-4" /> });
    // CP-31: managers can invite front-desk staff for their own business.
    tabs.push({ id: "team",       label: "Team",       icon: <Shield className="h-4 w-4" /> });
    // CP-36b: Notifications tab removed — moved to agency admin's
    // per-business settings (toggles + composer live there now).
  }
  return tabs;
}

type Member = {
  membership_id: string; user_id: string; full_name: string | null;
  email: string | null; phone: string | null;
  points_balance: number; tier: string; joined_at: string; visit_count: number;
};

type LedgerRow = {
  id: string;
  delta: number;
  rule_type: string;
  notes: string | null;
  created_at: string;
  // CP-42: joined from memberships/profiles in the page loader so the
  // front desk sees who each transaction belongs to.
  customer_name?: string | null;
};

export function ManagerDashboard(props: { business: Business; recent: LedgerRow[] }) {
  // CP-167: the live feed wraps the whole dashboard so every panel (and the
  // dashboard's own Recent activity / Needs-action) shares one channel.
  return (
    <DeskLiveProvider businessId={props.business.id}>
      <ManagerDashboardInner {...props} />
    </DeskLiveProvider>
  );
}

function ManagerDashboardInner({ business: initialBusiness, recent: initialRecent }: { business: Business; recent: LedgerRow[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [business, setBusiness] = useState<Business>(initialBusiness);
  const [tab, setTab] = useState<ManagerTab>("desk");
  // CP-212: tabs stay mounted once opened (hidden when inactive). Switching
  // used to unmount the panel you left and mount the next from scratch —
  // every switch re-ran all of that tab's queries and re-joined its realtime
  // channels, so Flippo's desk sat on spinners going back and forth. Now a
  // tab you've already visited shows instantly with its data, and keeps
  // itself fresh through the desk's live feed.
  const [seen, setSeen] = useState<Set<ManagerTab>>(() => new Set<ManagerTab>(["desk"]));
  useEffect(() => {
    setSeen((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  }, [tab]);
  // CP-147: the phone/code box is OPEN by default — for Flippo's the desk
  // asks for a phone number on most visits, and the extra tap to reveal the
  // box was the most common "where do I type it" question.
  const [mode, setMode] = useState<"idle" | "scanning" | "code-entry">("code-entry");
  const [code, setCode] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  // CP-95: remember the last member the desk worked with, so staff can
  // reopen them in one tap without asking the customer to scan again.
  const [lastMember, setLastMember] = useState<Member | null>(null);
  const [redemption, setRedemption] = useState<RedemptionLookup | null>(null);
  const [gift, setGift] = useState<GiftLookup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [offersSubTab, setOffersSubTab] = useState<"one-time" | "automated">("one-time");
  const [savingBiz, startBizSave] = useTransition();
  const [bizSavedAt, setBizSavedAt] = useState<Date | null>(null);

  // CP-22: figure out which role the caller has so we can hide Billing +
  // Insights from front desk. RLS still enforces the actual data block —
  // this is purely so staff don't see options they can't use.
  const [role, setRole] = useState<AppRole>(null);
  // CP-165: who is signed in — shows under the business name in the sidebar.
  const [whoami, setWhoami] = useState<string | null>(null);

  // CP-37.5: tutorial walkthrough state. Auto-opens once per role the
  // first time someone signs in (persisted to localStorage). Header
  // lightbulb button re-opens it any time.
  // CP-68.1: the tutorial's Role type has no "customer" — customers get no tutorial.
  // CP-167: the tutorial no longer opens by itself — it kept popping up on
  // the front-desk tablet every shift. It lives behind the Tutorial button
  // in the sidebar / phone header, on demand. dismissAutoOpen still runs on
  // close so the localStorage flag stays consistent if it's ever re-enabled.
  const [, dismissAutoOpen] = useTutorialAutoOpen(role === "customer" ? null : role);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  // CP-167: Recent activity used to be a one-shot server prop — it never
  // changed until a full reload. Now it re-fetches on every live tick.
  const live = useDeskLive();
  const [recent, setRecent] = useState<LedgerRow[]>(initialRecent);
  useEffect(() => {
    if (live.tick === 0) return;
    (async () => {
      const { data } = await createClient().rpc("business_recent_activity", { p_business_id: business.id, p_limit: 20 });
      if (Array.isArray(data)) {
        setRecent((data as any[]).map(r => ({
          id: r.id, delta: r.delta, rule_type: r.rule_type, notes: r.notes, created_at: r.created_at,
          customer_name: r.customer_name ?? null,
        })));
      }
    })();
  }, [live.tick, business.id]);
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.rpc("current_app_role", { p_business_id: business.id });
      const r = (typeof data === "string" ? data : (data as any)?.[0]) as AppRole;
      setRole(r);
      // CP-208: med spa managers open on the Overview (Dermis-style home).
      // Only if they haven't already clicked somewhere while the role loaded.
      if (business.layout_preset === "medspa" && (r === "business_manager" || r === "agency_admin")) {
        setTab((prev) => (prev === "desk" ? "overview" : prev));
      }
      const { data: nm } = await supabase.rpc("my_display_name");
      if (typeof nm === "string" && nm) setWhoami(nm);
    })();
  }, [business.id]);

  const visibleTabs = managerTabsFor(business, role);
  const isMedspa = business.layout_preset === "medspa";
  // CP-148: what needs a human right now — drives the badges on the nav.
  const actions = useDeskActions(business.id);
  // CP-162: the "Needs action" card doesn't just switch tabs — it scrolls to
  // the queue that needs the tap and flashes a ring around it.
  const [flashActions, setFlashActions] = useState(false);
  function jumpToActions(target: "desk" | "bookings") {
    setTab(target);
    setTimeout(() => {
      document.getElementById("desk-actions")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setFlashActions(true);
      setTimeout(() => setFlashActions(false), 2600);
    }, 120);
  }
  const badgeFor = (id: ManagerTab): number =>
    id === "bookings" ? actions.bookings : id === "desk" ? actions.reviews + actions.memberships : 0;
  // Recount whenever the user switches tabs (they probably just acted on something).
  // CP-212: at most once every 15 s from tab switches (it is 3 RPCs incl. a
  // 60-day bookings scan); live ticks (a real DB change) always recount.
  const lastCountAt = useRef(0);
  useEffect(() => {
    const now = Date.now();
    if (now - lastCountAt.current < 15_000) return;
    lastCountAt.current = now;
    actions.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  useEffect(() => {
    if (live.tick === 0) return;
    lastCountAt.current = Date.now();
    actions.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.tick]);
  // CP-212: the desk stays mounted in the background now — don't leave the
  // camera running behind another tab.
  useEffect(() => {
    if (tab !== "desk") setMode((m) => (m === "scanning" ? "code-entry" : m));
  }, [tab]);
  const roleLabel = role === "agency_admin" ? "Agency admin" : role === "business_manager" ? "Manager" : role === "business_staff" ? "Front desk" : "Manage";
  // If the user clicked into a tab that role-loading then disallows
  // (e.g. they were on Billing and the role resolved to business_staff),
  // bounce them back to the always-available Front desk.
  // CP-209: only once the role is known — otherwise a deep link like
  // ?tab=reports (the monthly email's button) bounced to the desk before the
  // manager tabs existed.
  useEffect(() => {
    if (role === null) return;
    if (!visibleTabs.some(t => t.id === tab)) setTab("desk");
  }, [visibleTabs, tab, role]);

  // CP-209: deep links — /manage?tab=reports&month=2026-09 from the email.
  // CP-210: Reports live inside Insights now (sub-tab). ?tab=reports from
  // the monthly email still works — it opens Insights → Monthly reports.
  const [reportMonth, setReportMonth] = useState<string | null>(null);
  const [insightsSub, setInsightsSub] = useState<"live" | "reports">("live");
  const openReports = () => { setInsightsSub("reports"); setTab("insights"); };
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "reports") openReports();
    else if (t) setTab(t as ManagerTab);
    setReportMonth(sp.get("month"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Save patches to the business record (products edits etc.). */
  function persistBusiness(patch: Partial<Business>) {
    const next = { ...business, ...patch };
    setBusiness(next);
    startBizSave(async () => {
      const supabase = createClient();
      const { error } = await supabase
        .from("businesses")
        .update({ services: next.services })
        .eq("id", business.id);
      if (!error) setBizSavedAt(new Date());
      else alert("Save failed: " + error.message);
    });
  }

  // CP-98: scan de-dupe. The camera scanner decodes the same QR many times
  // per second while it's in view, and USB scanners can double-trigger —
  // both used to fire resolveCode repeatedly ("scans twice" / flaky feel).
  // One lookup in flight at a time, and the same code is ignored for 2.5s.
  const resolvingRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  /** Smart resolver — tries member code first, then redemption code. */
  async function resolveCode(rawCode: string) {
    const c = rawCode.trim().toUpperCase();
    if (!c) { setErr("Empty code."); return; }
    const now = Date.now();
    if (resolvingRef.current) return;
    if (lastScanRef.current.code === c && now - lastScanRef.current.at < 2500) return;
    resolvingRef.current = true;
    lastScanRef.current = { code: c, at: now };
    try {
      await resolveCodeInner(c);
    } finally {
      resolvingRef.current = false;
    }
  }

  async function resolveCodeInner(c: string) {
    setErr(null);
    setGift(null);

    const supabase = createClient();

    // 0. CP-130: a PHONE NUMBER is the front desk's universal backup identity
    //    (Dutch Bros, Square, Toast, Bowlero, Topgolf all do this). Customers
    //    know their number; nobody knows a 6-char code. If what was typed is
    //    7+ digits with no letters, resolve by phone and stop — the code
    //    resolvers below would only ever miss on an all-digit string anyway.
    if (isPhoneLike(c)) {
      const { data: phData, error: phErr } = await supabase.rpc("resolve_member_by_phone",
        { p_phone: c, p_business_id: business.id });
      if (phErr) {
        setErr(`Couldn't look up that number — ${phErr.message}`);
        setMode("idle");
        return;
      }
      if (phData && phData.length > 0) {
        setMember(phData[0] as Member);
        setLastMember(phData[0] as Member);
        setMode("idle");
        return;
      }
      const digits = c.replace(/\D/g, "");
      setErr(digits.length < 10
        ? `No single member ends in ${digits}. Try the full 10-digit number.`
        : `No member with the number ${formatPhone(digits)} at this shop. Check the digits, or search by name below.`);
      return;
    }

    // 1. Try as a member code (6 hex chars)
    // CP-117: surface RPC errors instead of swallowing them. Previously the
    // error field was ignored, so any failure from this function (e.g. a
    // permission-gate helper that errored on a drifted DB) was masked as a
    // plain "not found" for EVERY code — the front desk had no way to tell a
    // real missing code from a broken lookup. Now a genuine error is shown.
    const { data: memData, error: memErr } = await supabase.rpc("resolve_member_by_code",
      { p_code: c, p_business_id: business.id });
    if (memErr) {
      setErr(`Couldn't look up that code — ${memErr.message}`);
      setMode("idle");
      return;
    }
    if (memData && memData.length > 0) {
      setMember(memData[0] as Member);
      setLastMember(memData[0] as Member);
      setMode("idle");
      return;
    }

    // 2. Try as a redemption code (7 alphanumeric)
    const { data: redData, error: redErr } = await supabase.rpc("resolve_redemption_by_code",
      { p_code: c, p_business_id: business.id });
    if (redErr) {
      setErr(`Couldn't look up that code — ${redErr.message}`);
      setMode("idle");
      return;
    }
    if (redData && redData.length > 0) {
      setRedemption(redData[0] as RedemptionLookup);
      setMode("idle");
      return;
    }

    // 3. CP-36b: try as a saved-gift code (7 alphanumeric too). When the
    //    cp36 SQL is applied, customers can present a saved-offer QR and
    //    the front desk fulfills it via fulfill_saved_offer.
    const { data: giftData, error: giftErr } = await supabase.rpc("resolve_saved_offer_by_code",
      { p_code: c, p_business_id: business.id });
    if (giftErr) {
      setErr(`Couldn't look up that code — ${giftErr.message}`);
      setMode("idle");
      return;
    }
    if (giftData && giftData.length > 0) {
      // CP-180: hand the whole row to GiftFulfillPanel — it shows who / what to
      // hand over / expiry, handles already-delivered + expired, and confirms.
      setGift(giftData[0] as GiftLookup);
      setMode("idle");
      return;
    }

    setErr(`No member, redemption, or gift found with code "${c}".`);
  }

  async function signOut() {
    const supabase = createClient();
    // CP-147: capture the role BEFORE signing out — it decides where to land.
    const wasFrontDesk = role === "business_staff";
    await supabase.auth.signOut();
    // CP-45: slug-aware — path-based access lives at /<slug>/manage, so a
    // bare "/login" loses the slug and 404s. Subdomain stays "/login".
    const base = pathname?.match(/^(.*?)\/manage(\/|$)/)?.[1] ?? "";
    // CP-147: front-desk PIN accounts have no email/password (CP-49), so
    // bouncing them to the email form was a dead end — "sign out" now
    // returns the tablet to the branded PIN pad. Managers land on the
    // staff sign-in (which also carries the "Enter with PIN" link).
    if (wasFrontDesk) {
      window.location.assign(`${base}/frontdesk`);
      return;
    }
    router.push(`${base}/login?staff=1`);
    router.refresh();
  }

  // Routed views
  // CP-98: the ScannerListener stays mounted while a panel is open, so the
  // desk can scan the NEXT customer without closing anything first — the
  // new scan simply swaps the panel. True "scan → pops up", zero clicks.
  // CP-212: these panels used to REPLACE the dashboard (early return), so
  // closing one remounted every tab and then router.refresh() re-rendered
  // the whole page on the server — after every single award. Now they cover
  // the dashboard, which stays mounted underneath; closing bumps the live
  // feed so Recent activity / counts update without a server round-trip.
  const closePanel = () => { setCode(""); setMode("code-entry"); live.bump(); window.scrollTo(0, 0); };
  let overlay: React.ReactNode = null;
  if (member) {
    overlay = (
      <>
        <ScannerListener onScan={(code) => resolveCode(code)} />
        <AwardPointsPanel
          business={business}
          member={member}
          // CP-147: back to the desk with the phone box open + cleared,
          // ready for the next customer.
          onClose={() => { setMember(null); closePanel(); }}
        />
      </>
    );
  } else if (gift) {
    overlay = (
      <>
        <ScannerListener onScan={(code) => resolveCode(code)} />
        <GiftFulfillPanel
          business={business}
          gift={gift}
          onClose={() => { setGift(null); closePanel(); }}
        />
      </>
    );
  } else if (redemption) {
    overlay = (
      <>
        <ScannerListener onScan={(code) => resolveCode(code)} />
        <RedemptionFulfillPanel
          business={business}
          redemption={redemption}
          onClose={() => { setRedemption(null); closePanel(); }}
        />
      </>
    );
  }

  return (
    <>
    {overlay}
    <div className={overlay ? "hidden" : "min-h-screen bg-zinc-50 lg:flex"}>
      {/* CP-30: USB QR scanner support — catches HID-class scanner
          keystrokes and runs resolveCode. No UI footprint.
          CP-98: enabled on EVERY tab (was desk-only) — staff can be on
          Offers or Users when a customer walks up, and the scan still
          pops the award panel instantly. */}
      {!overlay && (
        <ScannerListener
          onScan={(code) => resolveCode(code)}
        />
      )}

      {/* CP-148: LEFT SIDEBAR (lg+) — the CRM-familiar layout. Brand on
          top, sections in the middle with needs-action badges, tutorial /
          install / sign-out pinned to the bottom. Below lg (phones, portrait
          tablets) the original top header + scrolling tab bar remain. */}
      {/* CP-152: the sidebar wears the brand — a solid contrast band next to
          the white work area so the two never blur together. */}
      {/* CP-166: flat, narrower sidebar — a solid near-black slate with a
          thin brand accent line instead of the brand gradient; white text
          on a flat dark surface reads better than on a color ramp. */}
      <aside
        className="hidden lg:flex lg:flex-col w-56 shrink-0 sticky top-0 h-screen text-white bg-[#151a22] border-r border-black/40"
        style={{ boxShadow: `inset -3px 0 0 0 ${business.brand_colors.primary}` }}
      >
        <div className="px-4 h-16 flex items-center gap-3 border-b border-white/10">
          <div className="h-9 w-9 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0 shadow">
            {business.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={business.logo_url} alt="" className="h-full w-full object-contain p-1" />
            ) : (
              <span className="text-sm font-black" style={{ color: business.brand_colors.primary }}>{business.name[0]}</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-extrabold truncate leading-tight">{business.name}</div>
            {/* CP-165: the person, not just the role. */}
            <div className="text-[11px] text-zinc-400 truncate leading-tight">
              {whoami ? <><span className="font-bold text-zinc-100">{whoami}</span> · {roleLabel}</> : roleLabel}
            </div>
          </div>
        </div>

        {actions.total > 0 && (
          <button
            type="button"
            onClick={() => jumpToActions(actions.bookings > 0 && actions.reviews + actions.memberships === 0 ? "bookings" : "desk")}
            className="mx-4 mt-4 rounded-2xl bg-white px-3.5 py-3 text-left shadow-lg active:scale-[0.98] transition"
          >
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-amber-700">
              <span className="relative inline-flex">
                <Bell className="h-4 w-4" />
                <span className="absolute -top-1.5 -right-2 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">{actions.total}</span>
              </span>
              Needs action
            </div>
            <div className="text-[11px] text-zinc-700 mt-1 leading-snug">
              {[
                actions.reviews > 0 && `${actions.reviews} review / follow request${actions.reviews === 1 ? "" : "s"}`,
                actions.bookings > 0 && `${actions.bookings} booking request${actions.bookings === 1 ? "" : "s"}`,
                actions.memberships > 0 && `${actions.memberships} pass${actions.memberships === 1 ? "" : "es"} to confirm`,
              ].filter(Boolean).join(" · ")}
            </div>
          </button>
        )}

        {/* CP-165: compact nav — 36px rows, 13px labels, tighter groups. */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-px">
          <div className="px-2.5 pb-1 text-[9px] font-black uppercase tracking-[0.18em] text-zinc-500">{isMedspa ? "Practice" : "Front desk"}</div>
          {visibleTabs.filter(t => ["overview", "desk", "patients", "users", "bookings", "shop", "waivers"].includes(t.id)).map(t => <SideItem key={t.id} t={t} active={tab === t.id} badge={badgeFor(t.id)} primary={business.brand_colors.primary} onClick={() => setTab(t.id)} />)}
          {visibleTabs.some(t => ["builder", "offers", "news", "campaigns", "membership"].includes(t.id)) && (
            <div className="px-2.5 pt-3 pb-1 text-[9px] font-black uppercase tracking-[0.18em] text-zinc-500">{isMedspa ? "Patient app" : "Customer app"}</div>
          )}
          {visibleTabs.filter(t => ["builder", "offers", "news", "campaigns", "membership"].includes(t.id)).map(t => <SideItem key={t.id} t={t} active={tab === t.id} badge={0} primary={business.brand_colors.primary} onClick={() => setTab(t.id)} />)}
          {visibleTabs.some(t => ["insights", "billing", "team"].includes(t.id)) && (
            <div className="px-2.5 pt-3 pb-1 text-[9px] font-black uppercase tracking-[0.18em] text-zinc-500">Business</div>
          )}
          {visibleTabs.filter(t => ["insights", "billing", "team"].includes(t.id)).map(t => <SideItem key={t.id} t={t} active={tab === t.id} badge={0} primary={business.brand_colors.primary} onClick={() => setTab(t.id)} />)}
        </nav>

        <div className="border-t border-white/10 px-2.5 py-2 space-y-px">
          {/* CP-167: visible-but-quiet refresh — shows Live + last update. */}
          <DeskRefreshButton tone="dark" className="w-full justify-start" />
          <GuestAppLink tone="dark" />
          <div className="[&_button]:text-zinc-300 [&_button:hover]:bg-white/[0.07]"><ManagerPwaInstall primary={business.brand_colors.primary} businessName={business.name} /></div>
          {/* CP-210: Tutorial button removed to give the nav room. */}
          <button type="button" onClick={signOut} className="w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] font-semibold text-zinc-300 hover:bg-white/[0.07] hover:text-white">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
          {bizSavedAt && (
            <span className="px-3 text-[11px] text-emerald-200 flex items-center gap-1"><Check className="h-3 w-3"/> Saved</span>
          )}
        </div>
      </aside>

      <div className="flex-1 min-w-0">
      {/* Mobile / portrait-tablet header (hidden once the sidebar shows). */}
      <header className="bg-white border-b lg:hidden">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {business.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={business.logo_url} alt="" className="h-8" />
            ) : (
              <div className="h-8 px-3 rounded-full flex items-center text-white text-xs font-bold"
                style={{ background: business.brand_colors.primary }}>{business.name[0]}</div>
            )}
            <div>
              <div className="text-sm font-bold">{business.name}</div>
              {/* CP-42 fix: surface the actual role so it matches what the user can do. */}
              <div className="text-[10px] text-muted-foreground tracking-wider uppercase">{roleLabel}</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {actions.total > 0 && (
              <button
                type="button"
                onClick={() => setTab(actions.bookings > 0 && actions.reviews + actions.memberships === 0 ? "bookings" : "desk")}
                className="relative h-9 w-9 rounded-full hover:bg-zinc-100 flex items-center justify-center"
                aria-label={`${actions.total} things need action`}
                title="Needs action"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">{actions.total}</span>
              </button>
            )}
            <DeskRefreshButton compact />
            <ManagerPwaInstall primary={business.brand_colors.primary} businessName={business.name} />
            <GuestAppLink compact />
            <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="h-4 w-4 mr-1"/>Sign out</Button>
          </div>
        </div>
      </header>

      {/* CP-37.5: tutorial walkthrough overlay. */}
      <ManagerTutorial
        role={role === "customer" ? null : role}
        primary={business.brand_colors.primary}
        open={tutorialOpen}
        onClose={() => {
          setTutorialOpen(false);
          dismissAutoOpen();
        }}
      />

      {/* Tabs (below lg only — the sidebar carries them on desktop / landscape tablet) */}
      {/* CP-209: the active tab is a filled brand pill (was a thin underline
          that staff missed) and scrolls itself into view. */}
      <div className="bg-white border-b lg:hidden sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-2 py-2 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Sections">
          {visibleTabs.map(t => {
            const n = badgeFor(t.id);
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={on}
                aria-current={on ? "page" : undefined}
                ref={on ? (el) => { el?.scrollIntoView({ block: "nearest", inline: "center" }); } : undefined}
                onClick={() => setTab(t.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 h-9 rounded-full text-xs font-bold transition whitespace-nowrap shrink-0",
                  on ? "text-white shadow-md" : "text-zinc-600 bg-zinc-100 hover:bg-zinc-200"
                )}
                style={on ? { background: business.brand_colors.primary } : undefined}
              >
                {t.icon}{t.label}
                {n > 0 && <span className="ml-0.5 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">{n}</span>}
              </button>
            );
          })}
          {bizSavedAt && (
            <span className="ml-auto self-center text-[11px] text-emerald-600 flex items-center gap-1 pr-2">
              <Check className="h-3 w-3"/> Saved
            </span>
          )}
        </div>
      </div>

      {/* Desktop page title bar */}
      {/* CP-209: a real page title — brand icon chip + big label + section
          breadcrumb — so it's obvious which screen you're on. */}
      <div className="hidden lg:flex items-center justify-between px-6 h-16 bg-white border-b">
        <div className="flex items-center gap-3">
          <span className="h-9 w-9 rounded-xl grid place-items-center text-white shadow-sm" style={{ background: business.brand_colors.primary }}>
            {visibleTabs.find(t => t.id === tab)?.icon}
          </span>
          <div className="leading-tight">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">{sectionOf(tab, isMedspa)}</div>
            <div className="text-lg font-black text-zinc-900">{visibleTabs.find(t => t.id === tab)?.label}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-[11px] text-zinc-500">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>
          <DeskRefreshButton compact />
        </div>
      </div>

      <main className="max-w-2xl lg:max-w-none mx-auto p-4 lg:p-6 space-y-4">
        {/* CP-209: phones/tablets get the same "you are here" title. */}
        {tab !== "overview" && (
          <div className="lg:hidden flex items-center gap-2.5">
            <span className="h-8 w-8 rounded-lg grid place-items-center text-white" style={{ background: business.brand_colors.primary }}>
              {visibleTabs.find(t => t.id === tab)?.icon}
            </span>
            <div className="leading-tight">
              <div className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">{sectionOf(tab, isMedspa)}</div>
              <div className="text-base font-black text-zinc-900">{visibleTabs.find(t => t.id === tab)?.label}</div>
            </div>
          </div>
        )}
        {seen.has("overview") && isMedspa && (<Pane on={tab === "overview"}>
          <MedspaOverview
            business={business}
            whoami={whoami}
            openMarketing={() => setTab("campaigns")}
            openOffers={() => { setOffersSubTab("automated"); setTab("offers"); }}
            openPatients={() => setTab("patients")}
            openShop={() => setTab("shop")}
            openReports={openReports}
            openBuilder={() => setTab("builder")}
          />
        </Pane>)}

        {seen.has("builder") && isMedspa && (role === "business_manager" || role === "agency_admin") && (<Pane on={tab === "builder"}>
          <MedspaAppBuilder business={business} onSaved={(next) => { setBusiness(next); setBizSavedAt(new Date()); }} />
        </Pane>)}



        {seen.has("desk") && (<Pane on={tab === "desk"}>
            {/* CP-42 (round 3): Scanner hero MOVES UP to the top — Andrew
                uses this every shift, so it gets the first visual slot.
                Value strip moved to Insights where the impact data
                belongs; daily recap drops below scanner. */}

            {/* Hero CTA — CP-42: bigger title, glowing CTA, decorative
                blobs, brighter accent for the action buttons. */}
            <div
              className="rounded-3xl p-6 text-white relative overflow-hidden shadow-xl"
              style={{ background: `linear-gradient(135deg, ${business.brand_colors.primary} 0%, ${business.brand_colors.secondary} 100%)` }}
            >
              <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-white/15 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-16 -left-12 w-56 h-56 rounded-full bg-black/15 blur-3xl pointer-events-none" />
              <div className="relative">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-black tracking-widest uppercase bg-white/20 backdrop-blur-sm px-2.5 py-1 rounded-full mb-2">
                  <ScanLine className="h-3 w-3" /> Front desk · live
                </div>
                <h1 className="text-2xl font-black drop-shadow-sm">{isMedspa ? "Check a patient in" : "Scan to start"}</h1>
                <p className="text-sm text-white/90 mt-1.5 leading-snug">
                  {isMedspa
                    ? "Scan her QR or type her number, then log today's treatment. Her due date, aftercare and points update on the spot."
                    : "Scan a member's QR to award points, or scan a reward code to deliver a redemption."}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <Button
                    onClick={() => setMode("scanning")}
                    className="bg-white text-zinc-900 hover:bg-zinc-100 h-12 font-extrabold text-base shadow-lg"
                  >
                    <ScanLine className="h-5 w-5 mr-2"/> Scan code
                  </Button>
                  <Button
                    onClick={() => setMode(mode === "code-entry" ? "idle" : "code-entry")}
                    className="bg-white/15 backdrop-blur-sm border border-white/40 text-white hover:bg-white/25 h-12 font-extrabold text-base"
                  >
                    <UserSearch className="h-5 w-5 mr-2"/> Phone number
                  </Button>
                </div>
                {/* CP-130: phone number is the backup — say so where staff look. */}
                <div className="mt-3.5 grid grid-cols-3 gap-3 text-[11px] text-white/90 font-medium">
                  <div className="flex items-center gap-1.5"><ScanLine className="h-3.5 w-3.5"/> Scan their QR</div>
                  <div className="flex items-center gap-1.5"><UserSearch className="h-3.5 w-3.5"/> Or type their phone number</div>
                  {/* CP-30: USB scanner status indicator */}
                  <div className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
                    USB scanner ready
                  </div>
                </div>
              </div>
            </div>

            {/* CP-95: one-tap reopen of the last customer served — the panel
                re-fetches their live balance on open, so this is always
                safe even after awards. Kills the "please scan again so I
                can enter what you spent" dance. */}
            {/* CP-186: med spa — who's due, right under the scanner. */}
            {isMedspa && <DueTodayCard business={business} onOpenList={() => setTab("patients")} />}

            {lastMember && (
              <button
                type="button"
                onClick={() => setMember(lastMember)}
                className="w-full rounded-2xl border bg-white p-3.5 flex items-center gap-3 text-left shadow-sm ring-1 ring-black/5 active:scale-[0.99] hover:shadow-md transition"
              >
                <div
                  className="h-10 w-10 rounded-full flex items-center justify-center text-white font-bold shrink-0"
                  style={{ background: business.brand_colors.primary }}
                >
                  {(lastMember.full_name ?? "?")[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] uppercase tracking-widest font-bold text-zinc-400">
                    Previous customer
                  </div>
                  <div className="text-sm font-bold truncate">
                    {lastMember.full_name ?? "Unnamed member"}
                  </div>
                </div>
                <span
                  className="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-extrabold px-3 py-1.5 rounded-full text-white"
                  style={{ background: business.brand_colors.primary }}
                >
                  <History className="h-3.5 w-3.5" /> Reopen
                </span>
              </button>
            )}

            {/* CP-162: the big install card is gone — the small "Install"
                button in the sidebar footer / phone header is the only one. */}

            {/* Scanner panel */}
            {mode === "scanning" && (
              <div className="rounded-2xl border bg-white p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-sm">Point your camera at the QR</h3>
                  <Button variant="ghost" size="sm" onClick={() => setMode("idle")}>Cancel</Button>
                </div>
                <QrScanner onScan={(value) => resolveCode(value)} />
                {err && <p className="text-sm text-red-600 mt-2">{err}</p>}
              </div>
            )}

            {/* Manual code entry — CP-30: larger touch targets and clearer
                empty/error states for live front-desk use. */}
            {mode === "code-entry" && (
              <div className="rounded-2xl border bg-white p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-base">Phone number or code</h3>
                  <Button variant="ghost" size="sm" onClick={() => setMode("idle")}>Cancel</Button>
                </div>
                <form onSubmit={(e) => { e.preventDefault(); resolveCode(code); }} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground uppercase tracking-widest font-bold">
                      Ask for their phone number
                    </Label>
                    {/* CP-130: phone number is the backup identity. The box
                        takes a 10-digit number (any formatting) OR the old
                        member / redemption codes — isPhoneLike() routes it.
                        inputMode="tel" brings up the number pad on tablets;
                        letters still type for codes. */}
                    <Input
                      value={code}
                      onChange={e => setCode(e.target.value.toUpperCase())}
                      placeholder="(805) 555-0123"
                      maxLength={16}
                      inputMode="tel"
                      autoComplete="off"
                      // CP-30: noticeably larger input — easier to type into on
                      // a tablet at the front desk without misfiring.
                      className={cn(
                        "font-mono text-2xl text-center uppercase h-14",
                        isPhoneLike(code) ? "tracking-[0.15em]" : "tracking-[0.4em]",
                      )}
                    />
                    <p className="text-[11px] text-zinc-500 text-center">
                      Their 10-digit phone number. (Old member / redemption codes still work here too.)
                    </p>
                  </div>
                  {err && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
                      {err}
                    </div>
                  )}
                  <Button type="submit" className="w-full h-12 text-base font-bold">
                    Look up
                  </Button>
                </form>
              </div>
            )}

            {/* CP-42 (round 3): customer search + recap moved BELOW the
                scanner so the scan-to-start CTA gets the top slot. */}
            <CustomerSearch
              businessId={business.id}
              primary={business.brand_colors.primary}
              onPick={(h) => {
                const m: Member = {
                  membership_id: h.membership_id,
                  user_id: h.user_id,
                  full_name: h.full_name,
                  email: h.email,
                  phone: h.phone,
                  points_balance: h.points_balance,
                  tier: h.tier,
                  joined_at: h.joined_at,
                  visit_count: h.visit_count,
                };
                setMember(m);
                setLastMember(m);
              }}
            />

            <DailyRecapCard
              businessId={business.id}
              businessName={business.name}
              primary={business.brand_colors.primary}
              secondary={business.brand_colors.secondary}
            />

            {/* CP-162: announcements moved to the Users tab (they're a
                message to the whole member list, not a desk action). */}

            {/* CP-48: insights moved OFF the front-desk tab — they live in the
                Insights tab. The desk stays focused on day-to-day ops. */}

            {/* CP-162: anchor + flash target for the sidebar's Needs-action card. */}
            <div id="desk-actions" className={`scroll-mt-4 rounded-3xl transition-shadow duration-500 ${flashActions ? "ring-4 ring-amber-300 shadow-[0_0_0_10px_rgba(252,211,77,0.25)]" : ""}`}>
              <div className="space-y-6">
                <ReviewQueue business={business} />

                {/* CP-34: pending memberships awaiting in-person / external-link
                    payment confirmation. Self-hides when empty. */}
                <PendingMembershipsQueue business={business} />
              </div>
            </div>

            {/* CP-43.2: notification types / diagnostics / send-to-all
                removed from the front desk per Andrew — those live in the
                agency settings tab. Keeps the desk focused on day-to-day ops. */}

            {/* Recent activity */}
            <div className="rounded-2xl border bg-white">
              <div className="px-4 py-3 border-b flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-sm">Recent activity</h3>
              </div>
              <div className="divide-y">
                {recent.length === 0 ? (
                  <div className="p-6 text-center text-sm text-muted-foreground">No transactions yet.</div>
                ) : recent.map(r => {
                  // CP-42: avatar circle from initials makes the customer
                  // identity scannable at a glance.
                  const name = r.customer_name ?? "Guest";
                  const initials = name
                    .split(" ")
                    .map(s => s[0])
                    .filter(Boolean)
                    .slice(0, 2)
                    .join("")
                    .toUpperCase() || "?";
                  return (
                    <div key={r.id} className="px-4 py-3 flex items-center gap-3 text-sm">
                      <div
                        className="h-9 w-9 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0"
                        style={{ background: `linear-gradient(135deg, ${business.brand_colors.primary}, ${business.brand_colors.primary}cc)` }}
                      >
                        {initials}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold truncate">{name}</div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                          <span className="capitalize">{r.rule_type.replace(/_/g, " ")}</span>
                          <span className="opacity-50">•</span>
                          <span>{new Date(r.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                        </div>
                      </div>
                      <div className={r.delta >= 0 ? "text-emerald-600 font-bold shrink-0" : "text-rose-600 font-bold shrink-0"}>
                        {r.delta >= 0 ? "+" : ""}{r.delta} pts
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CP-43.2: app QR moved here — directly UNDER the activity log,
                per Andrew. Front desk shows it to walk-ins to open/join the
                app. */}
            <BusinessDiscoveryQR business={business} />
        </Pane>)}

        {/* CP-190: med spa Shop orders. */}
        {seen.has("shop") && <Pane on={tab === "shop"}><ShopOrdersPanel business={business} /></Pane>}

        {/* CP-186: med spa Patients tab — recall list first, directory under it. */}
        {seen.has("patients") && (<Pane on={tab === "patients"}>
          <div className="space-y-6">
            <DuePatientsPanel business={business} onOpen={(r) => setMember({ membership_id: r.membership_id, user_id: r.user_id, full_name: r.full_name, email: r.email, phone: r.phone, points_balance: r.points_balance, tier: r.tier, joined_at: r.joined_at, visit_count: r.visit_count })} />
            <MembersDirectory
              businessId={business.id}
              primary={business.brand_colors.primary}
              onPick={(m) => setMember(m as Member)}
            />
            {(role === "business_manager" || role === "agency_admin") && (
              <AnnouncementComposer
                businessId={business.id}
                primary={business.brand_colors.primary}
              />
            )}
          </div>
        </Pane>)}

        {seen.has("users") && (<Pane on={tab === "users"}>
          <div className="space-y-6">
            <MembersDirectory
              businessId={business.id}
              primary={business.brand_colors.primary}
              onPick={(m) => setMember(m as Member)}
            />
            {/* CP-86 / CP-162: announcements — MANAGER-ONLY, now with the
                member list it speaks to (was on the Front desk tab). */}
            {(role === "business_manager" || role === "agency_admin") && (
              <AnnouncementComposer
                businessId={business.id}
                primary={business.brand_colors.primary}
              />
            )}
          </div>
        </Pane>)}

        {seen.has("insights") && (<Pane on={tab === "insights"}>
          {/* CP-147: ONE insights page (BusinessInsights renders embedded inside
              InsightsDashboard). CP-210: two views, live insights and the
              monthly reports (the same report that's emailed on the 1st). */}
          <div className="space-y-4">
            <div className="inline-flex rounded-xl bg-zinc-100 p-1 gap-1" role="tablist" aria-label="Insights view">
              {([["live", "Live insights"], ["reports", "Monthly reports"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={insightsSub === id} onClick={() => setInsightsSub(id)}
                  className={cn("rounded-lg px-4 py-2 text-xs font-bold transition-colors flex items-center gap-1.5",
                    insightsSub === id ? "bg-white text-zinc-900 shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                  {id === "live" ? <BarChart3 className="h-3.5 w-3.5" /> : <FileBarChart className="h-3.5 w-3.5" />}{label}
                </button>
              ))}
            </div>
            {insightsSub === "live"
              ? <InsightsDashboard business={business} trends={<BusinessInsights business={business} variant="embedded" />} onOpenAutomations={() => setTab("campaigns")} />
              : <MonthlyReport business={business} initialMonth={reportMonth} />}
          </div>
        </Pane>)}

        {seen.has("offers") && (<Pane on={tab === "offers"}>
          <div className={cn("grid grid-cols-1 gap-6", offersSubTab === "one-time" && "lg:grid-cols-[1fr_360px]")}>
            <div className="space-y-4 min-w-0">
              {/* Sub-tabs: One-Time / Automated */}
              <div className="flex rounded-xl bg-zinc-100 p-1 gap-1">
                <button
                  onClick={() => setOffersSubTab("one-time")}
                  className={cn(
                    "flex-1 rounded-lg py-2 text-xs font-semibold transition-colors",
                    offersSubTab === "one-time"
                      ? "bg-white text-zinc-900 shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  One-Time offers
                </button>
                <button
                  onClick={() => setOffersSubTab("automated")}
                  className={cn(
                    "flex-1 rounded-lg py-2 text-xs font-semibold transition-colors",
                    offersSubTab === "automated"
                      ? "bg-white text-zinc-900 shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  ✨ Automated
                </button>
              </div>

              {offersSubTab === "one-time"  && <OffersManager           business={business} />}
              {offersSubTab === "automated" && <AutomatedOffersManager  business={business} />}
            </div>

            {/* CP-35: live phone-frame preview, scoped to offers only.
                Hidden on small screens (front-desk tablets); visible on
                lg+ so the manager can see customer banner + featured
                offer change in real time as they edit. */}
            {/* Automated has its own phone, showing the notification (CP-333). */}
            {offersSubTab === "one-time" && <ManagerOffersPreview business={business} />}
          </div>
        </Pane>)}

        {seen.has("bookings") && (<Pane on={tab === "bookings"}>
          <BookingsDesk
            business={business}
            isManager={role === "business_manager" || role === "agency_admin"}
            lastMember={lastMember}
            onBusinessPatched={(patch) => setBusiness(b => ({ ...b, ...patch }))}
            onActionsChanged={actions.refresh}
          />
        </Pane>)}
        {seen.has("news") && <Pane on={tab === "news"}><NewsManager business={business} /></Pane>}
        {seen.has("campaigns") && <Pane on={tab === "campaigns"}>{isMedspa
          ? <MedspaMarketing business={business} openOffers={() => { setOffersSubTab("automated"); setTab("offers"); }} openInsights={() => setTab("insights")} />
          : business.layout_preset === "entertainment"
            ? <VenueCampaigns business={business} />
            : <CampaignsStudio business={business} />}</Pane>}
        {seen.has("waivers") && <Pane on={tab === "waivers"}><ManagerWaiversTab business={business} /></Pane>}
        {seen.has("billing") && <Pane on={tab === "billing"}><ManagerBilling business={business} /></Pane>}
        {seen.has("membership") && <Pane on={tab === "membership"}><MembershipStudio business={business} /></Pane>}
        {seen.has("team") && (role === "business_manager" || role === "agency_admin") && (<Pane on={tab === "team"}>
          <div className="space-y-6">
            <TeamMembers
              businessId={business.id}
              callerRole={role}
              primary={business.brand_colors.primary}
            />
            {/* CP-49: PIN-based front desk management. */}
            <FrontDeskPins
              businessId={business.id}
              slug={business.slug}
              primary={business.brand_colors.primary}
            />
          </div>
        </Pane>)}
        {/* CP-36b: notifications surface (composer + toggles) moved to the
            agency admin's per-business settings. The manager dashboard no
            longer carries this tab — keeps the front-desk surface focused
            on day-to-day ops. */}
      </main>
      </div>
    </div>
    </>
  );
}

/**
 * CP-261: Campaigns for entertainment venues — the live email automations first, the one-time blast
 * composer (CP-160, still a design preview) second. ?tab=campaigns&view=blasts opens the second.
 */
function VenueCampaigns({ business }: { business: Business }) {
  const [view, setView] = useState<"automations" | "blasts">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "blasts" ? "blasts" : "automations");
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl bg-zinc-100 p-1 gap-1" role="tablist" aria-label="Campaigns view">
        {([["automations", "Automations"], ["blasts", "One-time blasts"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
            className={cn("rounded-lg px-4 py-2 text-xs font-bold transition-colors flex items-center gap-1.5",
              view === id ? "bg-white text-zinc-900 shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {id === "automations" ? <Bell className="h-3.5 w-3.5" /> : <Megaphone className="h-3.5 w-3.5" />}{label}
          </button>
        ))}
      </div>
      {view === "automations" ? <VenueAutomations business={business} /> : <CampaignsStudio business={business} />}
    </div>
  );
}

/** CP-212: a kept-alive tab — mounted once visited, hidden when not active. */
function Pane({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <div hidden={!on} className="space-y-4">{children}</div>;
}

// CP-148: sidebar item with optional needs-action badge.
/** CP-209: the sidebar group a tab lives in — the breadcrumb over the page title. */
function sectionOf(tab: ManagerTab, medspa: boolean): string {
  if (["overview", "desk", "patients", "users", "bookings", "shop", "waivers"].includes(tab)) return medspa ? "Practice" : "Front desk";
  if (["builder", "offers", "news", "campaigns", "membership"].includes(tab)) return medspa ? "Patient app" : "Customer app";
  return "Business";
}

function SideItem({ t, active, badge, primary, onClick }: {
  t: { id: ManagerTab; label: string; icon: React.ReactNode }; active: boolean; badge: number; primary: string; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] font-semibold transition text-left",
        // CP-209: active = white chip + brand bar on the left. Readable on
        // any brand color (a pale primary used to wash the white text out).
        active ? "bg-white text-zinc-900 shadow-md" : "text-zinc-300 hover:bg-white/[0.07] hover:text-white",
      )}
      style={active ? { boxShadow: `inset 3px 0 0 0 ${primary}` } : undefined}
      aria-current={active ? "page" : undefined}
    >
      <span className={cn("shrink-0", active ? "opacity-100" : "opacity-75")} style={active ? { color: primary } : undefined}>{t.icon}</span>
      <span className="flex-1 truncate">{t.label}</span>
      {badge > 0 && (
        <span className={cn("h-5 min-w-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center text-white", active ? "bg-rose-500" : "bg-rose-500 ring-2 ring-white/30")}>{badge}</span>
      )}
    </button>
  );
}

// CP-135: the waiver log needs the business's waiver titles for its filter.
function ManagerWaiversTab({ business }: { business: Business }) {
  const [waivers, setWaivers] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    (async () => {
      const { data } = await createClient()
        .from("business_waivers").select("id, title").eq("business_id", business.id).order("created_at");
      setWaivers((data ?? []) as { id: string; title: string }[]);
    })();
  }, [business.id]);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Every waiver customers have signed in the app. Search by name, email or phone; open a record to view or print the signed copy.
        Waivers themselves are created and versioned in the app builder.
      </p>
      <WaiverSubmissions business={business} waivers={waivers} />
    </div>
  );
}
