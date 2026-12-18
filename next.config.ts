import type { NextConfig } from "next";

// Security headers for every response (docs/SECURITY_PLAN.md). HSTS is added by Nginx
// in production so that local http://localhost development is not affected.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// Frames: only the Google map on programme and trip pages (Maps Embed API).
const pageCsp = {
  key: "Content-Security-Policy",
  value: ["base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'", "img-src 'self' data: blob:", "frame-src 'self' https://www.google.com"].join("; "),
};
// Uploaded files never run as part of the app: no scripts, no forms, sandboxed even if opened directly.
const fileCsp = { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" };

const nextConfig: NextConfig = {
  // The e2e test server builds into its own folder (.next-e2e) so it can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Programme attachments are up to 5 MB; the form adds a little on top. Every other action is small.
    serverActions: { bodySizeLimit: "6mb" },
  },
  // Development only: phones/tablets on the same Wi-Fi (set by `npm run dev:lan`).
  allowedDevOrigins: (process.env.DEV_ALLOWED_HOSTS ?? "").split(",").filter(Boolean),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Old addresses of pages that moved: Staff is now in Settings (drivers included).
  async redirects() {
    return [
      { source: "/staff", destination: "/settings/staff", permanent: true },
      { source: "/staff/:path*", destination: "/settings/staff/:path*", permanent: true },
      { source: "/travel/fleet/drivers/:path*", destination: "/settings/staff/:path*", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Files (attachments, receipts, tickets, staff photos) get a sandbox CSP instead of the page CSP.
      { source: "/((?!api/attachments/|api/receipts/|api/tickets/|api/users/).*)", headers: [pageCsp] },
      { source: "/api/attachments/:id", headers: [fileCsp] },
      { source: "/api/receipts/:id", headers: [fileCsp] },
      { source: "/api/tickets/:id", headers: [fileCsp] },
      { source: "/api/users/:id/photo", headers: [fileCsp] },
    ];
  },
};

export default nextConfig;
