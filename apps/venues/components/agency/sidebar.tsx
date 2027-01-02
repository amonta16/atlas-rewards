"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, Palette, Settings, ChevronsLeft, HelpCircle, LogOut, Shield, Radar, BarChart3, Rocket, Wallet, Smartphone, MapPin, Filter, TrendingUp, Star, Send, ClipboardCheck, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { OceanBackground } from "@/components/site/ocean-background";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

type NavItem = { href: string; label: string; icon: React.ReactNode; adminOnly?: boolean; badge?: string };

const NAV: NavItem[] = [
  { href: "/agency",              label: "My Apps",     icon: <LayoutGrid className="h-4 w-4" /> },
  // CP-295: new clients from paid to live — steps, procedures, booking the onboarding call for
  // them, owner invite links. Admins and VAs (onboarding is VA work too); the page checks.
  { href: "/agency/onboarding",   label: "Onboarding",  icon: <ClipboardCheck className="h-4 w-4" />, badge: "New" },
  // CP-111: Founder Headquarters — meetings, field-sales calendar, action
  // items, door-to-door scorecard. adminOnly here is cosmetic; the page
  // enforces the agency_admin check server-side.
  { href: "/agency/headquarters", label: "Headquarters", icon: <Radar className="h-4 w-4" />, adminOnly: true },
  // CP-60: analytics split into its own tab. CP-111 rebuilt it as Revenue
  // Analytics (live vs pipeline MRR) and absorbed the CP-50 /agency/pipeline
  // board — that route now permanently redirects here.
  { href: "/agency/analytics",    label: "Revenue Analytics", icon: <BarChart3 className="h-4 w-4" />, adminOnly: true },
  // CP-112: internal bookkeeping — hosting costs, bills, expenses, mileage,
  // receipts, accountant export. Server-side admin gate in the page.
  { href: "/agency/bookkeeping",  label: "Bookkeeping", icon: <Wallet className="h-4 w-4" />, adminOnly: true },
  // CP-275: the Automation Hub left the menu. Journeys install themselves on every new business
  // (trg_wf_suite_on_business) and are switched on/off per business (med spa desk → Journey, venue
  // manager → automations). The page still works at /agency/automations for editing journey copy.
  // CP-235: bird's-eye view of every funnel and site (not a builder). Admin gate in the page.
  { href: "/agency/funnels",      label: "Funnels",      icon: <Filter className="h-4 w-4" />, adminOnly: true },
  // CP-232: instant app previews (ads lead magnet). Admin gate in the page.
  { href: "/agency/previews",     label: "App Previews", icon: <Smartphone className="h-4 w-4" />, adminOnly: true },
  // CP-323: apps the team builds for door visits (no sales page, no expiry). Admin gate in the page.
  { href: "/agency/pitch-apps",   label: "Pitch Apps",   icon: <MapPin className="h-4 w-4" />, adminOnly: true, badge: "New" },
  // CP-238: lead magnet visits → opt-ins → bookings → paid, and the follow-up emails. Admin gate in the page.
  { href: "/agency/lead-funnel",  label: "Lead Funnel",  icon: <TrendingUp className="h-4 w-4" />, adminOnly: true },
  // CP-250: Atlas's own cold email to med spas (find → read site → AI email 1 → review → 3 steps). Admin gate in the page.
  { href: "/agency/outreach",     label: "Outreach",     icon: <Send className="h-4 w-4" />, adminOnly: true, badge: "New" },
  // CP-342: the med spa Ask tab, per clinic: on/off, AI cost, patients waiting. Admin gate in the page.
  { href: "/agency/ask",          label: "Ask Tab",      icon: <MessageCircleQuestion className="h-4 w-4" />, adminOnly: true, badge: "New" },
  // CP-240 review screenshots + CP-275 client results, one menu item with two tabs. Admin gate in the page.
  { href: "/agency/reviews",      label: "Reviews & Results", icon: <Star className="h-4 w-4" />, adminOnly: true },
  // CP-33: White Label tab hidden from sidebar — placeholder until we
  // actually build out the master Atlas brand splash. The route file
  // (/agency/white-label/page.tsx) is still there if we re-enable it.
  // { href: "/agency/white-label",  label: "White Label", icon: <Palette className="h-4 w-4" /> },
  // CP-31: Team management for assistant agency admins.
  { href: "/agency/team",         label: "Team",        icon: <Shield className="h-4 w-4" />, adminOnly: true },
  // CP-63: Atlas Command — configure the mobile Admin/Field App (reps only).
  { href: "/agency/admin-app",    label: "Admin App",   icon: <Rocket className="h-4 w-4" />, adminOnly: true },
  { href: "/agency/settings",     label: "Settings",    icon: <Settings className="h-4 w-4" />, adminOnly: true },
];

/**
 * Agency dashboard sidebar.
 *
 * CP-328: the brand's dark fluted glass (same as /login and the site bands).
 * Stays in view while the page scrolls; a long menu scrolls inside it.
 */
export function Sidebar({
  context, contextLabel, role = "agency_admin",
}: { context?: string; contextLabel?: string; role?: "agency_admin" | "agency_va" }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);

  // CP-62: a VA only sees "My Apps"; the admin-only tabs are hidden.
  const nav = role === "agency_va" ? NAV.filter(item => !item.adminOnly) : NAV;

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <aside
      className={cn(
        "sticky top-0 isolate flex h-screen shrink-0 flex-col overflow-hidden text-white transition-all duration-200",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <OceanBackground tint={false} className="-z-10" />
      {/* a dark wash so the menu text always reads over the glass */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[#02050D]/55" />

      {/* Logo */}
      <div className="relative h-20 shrink-0 flex items-center justify-center border-b border-white/10 px-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/atlas-engine-logo.png"
          alt="Atlas Engine"
          className={cn("transition-all", collapsed ? "h-8" : "h-12", "drop-shadow-lg")}
        />
      </div>

      {/* Collapse toggle */}
      <button
        onClick={() => setCollapsed(c => !c)}
        className="relative mx-3 mt-3 flex items-center gap-2 text-xs text-white/60 hover:text-white"
      >
        <ChevronsLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
        {!collapsed && <span>Collapse</span>}
      </button>

      {/* Sub-account context picker (visible when inside a business) */}
      {context && !collapsed && (
        <div className="relative mx-3 mt-4">
          <button className="w-full flex items-center justify-between rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 backdrop-blur-sm">
            <span className="truncate text-left">{contextLabel ?? context}</span>
            <span className="text-white/60 text-xs">⇅</span>
          </button>
        </div>
      )}

      {/* Nav */}
      <nav className="adm-nav relative mt-4 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
        {nav.map(item => {
          const active = pathname === item.href || (item.href !== "/agency" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "adm-glass flex items-center gap-3 rounded-xl py-2 text-sm font-medium transition-colors",
                collapsed ? "justify-center px-0" : "px-3",
                active && "adm-glass-on",
              )}
            >
              {item.icon}
              {!collapsed && <span>{item.label}</span>}
              {!collapsed && item.badge && <span className="ml-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#9BD0FF] ring-1 ring-white/15">{item.badge}</span>}
              {!collapsed && active && !item.badge && <span className="ml-auto text-xs">›</span>}
            </Link>
          );
        })}
      </nav>

      {/* Support: one compact row, so the whole menu fits on a laptop screen */}
      {!collapsed && (
        <Link href="/agency/settings" className="relative mx-3 mb-2 flex shrink-0 items-center gap-3 rounded-xl px-3 py-1.5 text-white/80 hover:text-white">
          <HelpCircle className="h-4 w-4 shrink-0" />
          <span className="text-xs leading-snug"><span className="block font-semibold text-white">Need support?</span>Set your contact in Settings</span>
        </Link>
      )}

      {/* Sign out */}
      <button
        onClick={signOut}
        className={cn("adm-glass relative mx-3 mb-3 flex shrink-0 items-center gap-3 rounded-xl py-2 text-sm font-medium transition-colors", collapsed ? "justify-center px-0" : "px-3")}
      >
        <LogOut className="h-4 w-4" />
        {!collapsed && <span>Sign out</span>}
      </button>
    </aside>
  );
}
