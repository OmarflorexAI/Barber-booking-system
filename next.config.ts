import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Supabase Storage public files (demo Barber, Service and cover photos) go through the image
// optimizer: resized per screen and served as AVIF/WebP instead of the raw upload.
const storageHost = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;

const nextConfig: NextConfig = {
  cacheComponents: true,
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 480, 640, 750, 828, 1080, 1200, 1440, 1920, 2560, 3200],
    imageSizes: [96, 128, 192, 256, 384],
    qualities: [75, 85, 90],
    remotePatterns: storageHost
      ? [{ protocol: "https", hostname: storageHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  // Baseline hardening. No full CSP yet (Turnstile, Stripe and the shaders would need a nonce setup);
  // frame-ancestors alone stops clickjacking on the manage link and the staff app.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // The Spanish landing and legal pages were retired (2026-11-20): the site is English and
  // browsers offer a translation. Old links and search results land on the English page.
  async redirects() {
    return [
      { source: "/es", destination: "/", permanent: true },
      { source: "/es/privacy", destination: "/privacy", permanent: true },
      { source: "/es/terms", destination: "/terms", permanent: true },
      // Simplified flow (step 4): the Owner's five tabs. Old bookmarks and magic links keep
      // working; Next keeps the query string on a redirect.
      { source: "/app/shop", destination: "/app/profile", permanent: true },
      { source: "/app/settings", destination: "/app/profile", permanent: true },
      { source: "/app/settings/services", destination: "/app/services", permanent: true },
      { source: "/app/settings/blocklist", destination: "/app/clients", permanent: true },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Error monitoring (Sentry) wraps the config only when a DSN is set, so dev and CI builds
// without keys stay untouched. Source maps upload only with SENTRY_AUTH_TOKEN (plus
// SENTRY_ORG and SENTRY_PROJECT). No CSP connect-src exists yet; if one is added, allow
// the DSN's ingest host there.
const sentryOn = Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN);

export default sentryOn
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
      silent: !process.env.CI,
      telemetry: false,
    })
  : nextConfig;
