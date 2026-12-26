/** @type {import('next').NextConfig} */
const nextConfig = {
  // packages/core ships TypeScript source; Next compiles it with the app.
  transpilePackages: ["@atlas/core"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.supabase.co" },
      { protocol: "https", hostname: "**.supabase.in" },
    ],
  },
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: true },
  // CP-325: a pitch app whose med spa went live now opens the real app (and never replays the pitch's gift).
  async redirects() {
    return [["pv-tour-dermscapes-medical-spa-yxgyrl", "dermscapes"]].flatMap(([pitch, slug]) => [
      { source: `/open/${pitch}`, destination: `/${slug}`, permanent: false },
      { source: `/${pitch}/:path*`, destination: `/${slug}/:path*`, permanent: false },
    ]);
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },
};
export default nextConfig;
