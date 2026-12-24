import type { NextConfig } from "next";

// Security headers for every response. HSTS is added by Nginx in production so that local
// http://localhost development is not affected.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Content-Security-Policy",
    value: ["base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'", "img-src 'self' data: blob:"].join("; "),
  },
];

const nextConfig: NextConfig = {
  // The e2e test server builds into its own folder (.next-e2e) so it can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Programme files are up to 5 MB (src/lib/attachment-rules.ts); the form adds a little on top.
    // Nginx allows the same (client_max_body_size 6m). Every other action is small.
    serverActions: { bodySizeLimit: "6mb" },
  },
  // The development badge sits at the bottom right, away from the side bar's language switch.
  devIndicators: { position: "bottom-right" },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
