import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const isDev = process.env.NODE_ENV !== "production";
/** GA4 hanya aktif di production bila ID diisi; CSP dilonggarkan khusus host Google Analytics. */
const ga =
  process.env.NEXT_PUBLIC_APP_ENV === "production" && Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);

/**
 * Content Security Policy statis (PRD 19). Tanpa nonce agar halaman publik tetap bisa
 * di-prerender (SEO & LCP). 'unsafe-inline' pada script dibutuhkan untuk skrip hidrasi
 * Next.js; migrasi ke CSP berbasis nonce dicatat sebagai tindak lanjut.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}${ga ? " https://www.googletagmanager.com" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${ga ? " https://*.google-analytics.com https://*.googletagmanager.com" : ""}`,
  "font-src 'self'",
  `connect-src 'self' https://challenges.cloudflare.com https://*.sentry.io https://*.ingest.sentry.io${
    ga
      ? " https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com"
      : ""
  }`,
  "frame-src 'self' https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    authInterrupts: true,
  },
  serverExternalPackages: ["@node-rs/argon2", "pino"],
  // SVG logo dibaca saat runtime untuk dirender ke PNG (email & ikon).
  outputFileTracingIncludes: {
    "/brand/email-logo.png": ["./public/brand/*.svg"],
    "/apple-icon": ["./public/brand/*.svg"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Area privat tidak diindeks mesin pencari (PRD 17).
        source: "/:prefix(dashboard|admin|checkout)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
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
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  // Source map hanya diunggah bila SENTRY_AUTH_TOKEN tersedia (CI/Vercel).
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  telemetry: false,
});
