"use client";
/**
 * App chrome: the white top bar (wordmark or title, search + bag), the
 * Back bar for detail screens, and the five-tab bottom bar
 * (Home · Shop · Ask · Rewards · Profile; clinics without Ask keep Scan).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { rememberClinic } from "@/lib/remember";
import { teamChat } from "@/lib/team-chat";
import { IcBack, IcBag, IcChat, IcGift, IcHome, IcScan, IcSearch, IcUser } from "./icons";
import { GlideTabLink, useGlideBack } from "./glide";
import { useBarDrop } from "./use-bar-drop";

/** The middle tab: questions where the clinic has Ask on (CP-342), the check-in code everywhere else. */
const ASK_TAB = { to: "/ask", label: "Ask", Icon: IcChat };
const TABS = [
  { to: "", label: "Home", Icon: IcHome },
  { to: "/shop", label: "Shop", Icon: IcBag },
  { to: "/scan", label: "Scan", Icon: IcScan },
  { to: "/rewards", label: "Rewards", Icon: IcGift },
  { to: "/profile", label: "Profile", Icon: IcUser },
] as const;

/** Unread replies from the team. Checked when the patient moves around or comes back to the app, at most every 20 seconds. */
function useUnread({ slug, clinicId, ask, signedIn, unread }: TabBarProps, path: string) {
  const [n, setN] = useState(unread);
  const chat = useMemo(() => teamChat({ slug, clinicId, userId: null, name: null, phone: null, replier: null }), [slug, clinicId]);
  useEffect(() => { setN(unread); }, [unread]);
  useEffect(() => {
    if (!ask || !signedIn) return;
    const check = (force = false) => {
      if (document.visibilityState !== "visible" || (!force && Date.now() - lastCheck < 20_000)) return;
      lastCheck = Date.now();
      chat.unread().then(setN).catch(() => {});
    };
    check(clinicId === "example");
    const seen = () => setN(0), back = () => check();
    window.addEventListener("ms-ask-read", seen);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("ms-ask-read", seen); document.removeEventListener("visibilitychange", back); };
  }, [chat, ask, signedIn, clinicId, path]);
  return n;
}
let lastCheck = 0;

type TabBarProps = {
  slug: string; clinicId: string;
  /** The clinic has Ask on. */
  ask: boolean; signedIn: boolean; unread: number;
  /** A reward is ready to redeem. */
  rewards: boolean;
};
export function TabBar(props: TabBarProps) {
  const { slug, ask, rewards } = props;
  const path = usePathname() ?? "";
  const base = `/${slug}`;
  const unread = useUnread(props, path);
  const bar = useRef<HTMLElement>(null);
  const drop = useBarDrop(bar);
  const dots: Record<string, string | false> = { "/rewards": rewards && "a reward is ready", "/ask": unread > 0 && "new reply" };
  useEffect(() => { rememberClinic(slug); }, [slug]);
  return (
    <nav
      ref={bar}
      aria-label="App"
      data-glide-tabs
      className="glide-tabbar fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-md items-stretch justify-around rounded-t-[22px] bg-white px-2 pt-2.5 shadow-bar"
      style={{ paddingBottom: "calc(0.55rem + env(safe-area-inset-bottom, 0px))", transform: drop ? `translateY(${drop}px)` : undefined }}
    >
      {TABS.map((t) => {
        const { to, label, Icon } = t.to === "/scan" && ask ? ASK_TAB : t;
        const href = `${base}${to}`;
        const active = to === "" ? path === base : path === href || path.startsWith(`${href}/`);
        return (
          <GlideTabLink key={label} href={href} aria-current={active ? "page" : undefined} className="flex flex-1 flex-col items-center gap-[3px] py-0.5 transition-transform active:scale-95">
            <span className="relative">
              <Icon className={`h-[26px] w-[26px] ${active ? "text-ink" : "text-faint"}`} strokeWidth={active ? 1.9 : 1.55} />
              {dots[to] && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-brand ring-2 ring-white"><span className="sr-only">{dots[to]}</span></span>}
            </span>
            <span className={`text-[12.5px] ${active ? "font-semibold text-ink" : "font-medium text-faint"}`}>{label}</span>
          </GlideTabLink>
        );
      })}
    </nav>
  );
}

function Actions({ slug }: { slug: string }) {
  return (
    <div className="-mr-2 flex items-center">
      <Link href={`/${slug}/shop?tab=treatments&focus=1`} aria-label="Search" className="grid h-12 w-[46px] place-items-center"><IcSearch className="h-[30px] w-[30px]" strokeWidth={1.75} /></Link>
      <Link href={`/${slug}/orders`} aria-label="My purchases" className="grid h-12 w-[46px] place-items-center"><IcBag className="h-[30px] w-[30px]" strokeWidth={1.75} /></Link>
    </div>
  );
}

/** Tab header: title (or the clinic wordmark on Home) with search + bag on the right. */
export function TopBar({ slug, title, wordmark, banner }: { slug: string; title?: string; wordmark?: React.ReactNode;
  /** CP-336: a 44px strip above the bar (an occasion). It scrolls away; the bar stays. */
  banner?: React.ReactNode }) {
  if (banner) return (
    <header className="glide-header sticky -top-11 z-30 bg-white">
      {banner}
      <div className="flex h-[60px] items-center justify-between px-5">
        {wordmark ?? <h1 className="text-[25px] font-semibold tracking-[-0.015em]">{title}</h1>}
        <Actions slug={slug} />
      </div>
    </header>
  );
  return (
    <header className="glide-header sticky top-0 z-30 flex h-[60px] items-center justify-between bg-white px-5" style={{ paddingTop: "env(safe-area-inset-top, 0px)", boxSizing: "content-box" }}>
      {wordmark ?? <h1 className="text-[25px] font-semibold tracking-[-0.015em]">{title}</h1>}
      <Actions slug={slug} />
    </header>
  );
}

/** Detail screens: "‹ Back", a centred title, search + bag. */
export function SubBar({ slug, title, fallback }: { slug: string; title: string; fallback: string }) {
  const back = useGlideBack(fallback);
  return (
    <header className="glide-header sticky top-0 z-30 grid h-[60px] grid-cols-[1fr_auto_1fr] items-center bg-white px-4" style={{ paddingTop: "env(safe-area-inset-top, 0px)", boxSizing: "content-box" }}>
      <button type="button" onClick={back} className="flex h-11 items-center pr-3 gap-0.5 justify-self-start text-[14.5px] font-medium text-sub">
        <IcBack className="h-4 w-4" strokeWidth={2} />Back
      </button>
      <h1 className="truncate text-[18.5px] font-semibold tracking-[-0.01em]">{title}</h1>
      <div className="justify-self-end"><Actions slug={slug} /></div>
    </header>
  );
}

/** The clinic's logo, or its name set as a letter-spaced wordmark. */
export function Wordmark({ name, logoUrl, size = "md", invert }: { name: string; logoUrl: string | null; size?: "sm" | "md" | "lg"; invert?: boolean }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt={name} className={size === "lg" ? "mx-auto h-14 w-auto max-w-[240px] object-contain" : size === "sm" ? "h-10 w-auto max-w-[180px] object-contain" : "h-9 w-auto max-w-[150px] object-contain"} />;
  }
  return (
    <span className={`font-bold uppercase ${size === "lg" ? "text-[30px] tracking-[0.22em]" : size === "sm" ? "text-[15px] tracking-[0.16em]" : "text-[18.5px] tracking-[0.2em]"} ${invert ? "text-white" : "text-ink"}`}>
      {name}
    </span>
  );
}
