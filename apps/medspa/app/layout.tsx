import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { GlideOverlays } from "@/components/glide-overlays";
import { NativeBridge } from "@/components/native-bridge";
import { SkipLink } from "@/components/skip-link";

const hanken = localFont({ src: "./fonts/hanken.woff2", weight: "100 900", display: "swap", variable: "--font-hanken" });

export const metadata: Metadata = {
  title: { default: "Atlas Med Spa", template: "%s" },
  description: "Your med spa: memberships, treatments, rewards and booking in one app.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Med Spa" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Accessibility (WCAG 1.4.4): no maximumScale, so people can pinch-zoom.
  // The Android/iOS shell locks itself at 1x (components/native-bridge.tsx).
  viewportFit: "cover",
  themeColor: "#F5F6F5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={hanken.variable}>
      <body className="bg-page font-sans text-ink antialiased"><SkipLink />{children}<GlideOverlays /><NativeBridge /></body>
    </html>
  );
}
