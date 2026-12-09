import type { NextConfig } from "next";

// Sent with every page: HTTPS only, no framing by other sites (clickjacking), no MIME
// sniffing, a private referrer, and no camera/microphone/location access.
// Browsers remember to use HTTPS only for a year (HSTS).
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The audition profile was briefly at /acting-profile (Dec 2026)
  async redirects() {
    return [{ source: "/acting-profile", destination: "/audition-profile", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Vercel restores .next/cache between deploys, and the restored Turbopack
    // cache served stale CSS (new Tailwind tokens and @utility classes missing).
    // Builds take under a minute without it.
    turbopackFileSystemCacheForBuild: false,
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

export default nextConfig;
