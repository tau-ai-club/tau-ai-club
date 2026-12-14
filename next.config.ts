import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

// Report-only for now (QA audit S7): violations show in the browser console, nothing is
// blocked. Inline scripts/styles are allowed because Next's bootstrap and the intro
// script are inline; tighten with nonces before enforcing.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self'",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

// /summit is a standalone static page (public/summit): it loads Google Fonts.
const SUMMIT_CSP = CSP.replace("style-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com").replace(
  "font-src 'self'",
  "font-src 'self' https://fonts.gstatic.com",
);

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy-Report-Only", value: CSP },
];

const nextConfig: NextConfig = {
  // Cache Components is off on purpose: next-intl's static rendering is
  // proven on the classic model (`revalidate` + setRequestLocale). See CLAUDE.md.
  cacheComponents: false,
  poweredByHeader: false,
  // Live bug 23.11: after the IBM Plex merge, tauaiclub.com kept serving a CSS file from
  // Vercel's shared `/_next/static/immutable/*` namespace whose Tailwind part was the old
  // Rubik build, even after a redeploy without cache and a CDN purge (files that already
  // exist there by name are never uploaded again). Opting out serves each deployment's own
  // CSS/JS (with `?dpl=`), and the salt gives every file a new name once.
  supportsImmutableAssets: false,
  outputHashSalt: "2026-11-23",
  async redirects() {
    // One management area (DECISIONS 01.12): the founders' tab moved into /admin; its board is
    // /admin/tasks. Old addresses forward, in both languages ("/he/…" is first sent to "/…" by
    // next-intl, then lands here). Temporary, so the area can still change shape.
    return ["", "/en"].flatMap((p) => [
      { source: `${p}/founders`, destination: `${p}/admin/tasks`, permanent: false },
      { source: `${p}/founders/:path+`, destination: `${p}/admin/tasks/:path+`, permanent: false },
    ]);
  },
  async headers() {
    // Every path except /api/lessons/*: that route sends its own, stricter headers (a CSP
    // sandbox, and X-Frame-Options SAMEORIGIN so the site's lesson page can frame it).
    return [
      { source: "/((?!api/lessons/|summit(?:/|$)).*)", headers: SECURITY_HEADERS },
      {
        source: "/summit/:path*",
        headers: [
          ...SECURITY_HEADERS.filter((h) => h.key !== "Content-Security-Policy-Report-Only"),
          { key: "Content-Security-Policy-Report-Only", value: SUMMIT_CSP },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    // Profile photos (up to 2 MB) go through a Server Action; the default limit is 1 MB.
    serverActions: { bodySizeLimit: "3mb" },
    // Same bug: build from scratch each time, so a restored Turbopack cache can't hand the
    // Tailwind loader an old globals.css. Costs a little build time.
    turbopackFileSystemCacheForBuild: false,
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
};

export default withNextIntl(nextConfig);
