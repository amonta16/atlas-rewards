import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { NativeShell } from "@/components/native/native-shell";
// CP-218: no boot screen may hang forever (see boot-watchdog.tsx).
import { BootWatchdogScript } from "@/components/ui/boot-watchdog";
import { HydrationMark } from "@/components/ui/hydration-mark";
import { OfflineGuard } from "@/components/ui/offline-guard";
import { CookieBanner } from "@/components/legal/cookie-banner";
import { SkipLink } from "@/components/skip-link";
export const metadata: Metadata = {
  metadataBase: new URL("https://atlas-engine.app"),
  title: {
    default: "Atlas Engine — Loyalty for Local Business",
    template: "%s · Atlas Engine",
  },
  description:
    "Your own branded loyalty app. Live in 30 minutes. Built for local business.",
  // CP-41: explicit Atlas-engine.app icons. The per-business [business]/
  // layout overrides these with the business's logo for customer apps;
  // these defaults are what shows on atlas-engine.app itself + tabs.
  icons: {
    icon: "/atlas-favicon.png",
    apple: "/atlas-apple-touch.png",
    shortcut: "/atlas-favicon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Atlas Engine",
    statusBarStyle: "default",
  },
  // Meta Business Manager domain verification for atlas-engine.app (Brand safety → Domains).
  // Must be in the server-rendered <head>; Next prints it as <meta name="facebook-domain-verification" ...>.
  verification: {
    other: { "facebook-domain-verification": "t5fpe6a0joj05utttqf97vz21xcdle" },
  },
  openGraph: {
    title: "Atlas Engine — Loyalty for Local Business",
    description: "Your own branded loyalty app. Live in 30 minutes.",
    siteName: "Atlas Engine",
    type: "website",
  },
};
export const viewport: Viewport = {
  themeColor: "#0a3d62",
  width: "device-width",
  initialScale: 1,
  // Accessibility (WCAG 1.4.4): pinch-zoom stays ON for the web. CP-84's
  // iOS "stuck zoomed in after login" came from inputs under 16px; inputs are
  // now 16px+ on touch screens (globals.css) and the native shell still locks
  // itself at 1x (components/native/native-shell.tsx → lockNativeZoom).
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* CP-164: open the TLS connection to Supabase (API + image CDN)
            while the HTML is still parsing — saves ~100–300 ms on the first
            image and the first RPC on every cold open. */}
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <>
            <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
          </>
        )}
      </head>
      <body className="min-h-screen antialiased">
        <SkipLink />
        <BootWatchdogScript />
        <HydrationMark />
        <OfflineGuard />
        <CookieBanner />
        {/* CP-31: app-wide toaster — every alert() should migrate to this. */}
        {/* CP-76: native shell glue — renders nothing on the web/PWA. */}
        <NativeShell />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}