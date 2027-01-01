import type { NextConfig } from "next";

// Security headers for every response. HSTS is added by Nginx in production so that local
// http://localhost development is not affected.
const isProd = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation: "Use where I am now" (HereButton) reads it once, after a tap.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Content-Security-Policy",
    value: [
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "img-src 'self' data: blob:",
      // Production only (development needs eval for hot reload): scripts, styles, fetches, fonts
      // and workers from this site alone, so an injected script cannot load more or send data away
      // (security review 24 Dec 2026, item 3). Next.js streams inline scripts, hence 'unsafe-inline';
      // the only frame is Google's map.
      ...(isProd
        ? [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline'",
            "style-src 'self' 'unsafe-inline'",
            "connect-src 'self'",
            "font-src 'self' data:",
            "worker-src 'self' blob:",
            "manifest-src 'self'",
            "media-src 'self'",
            "frame-src 'self' https://www.google.com",
          ]
        : []),
    ].join("; "),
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
    // The map's frame sets its own: Google's script runs only in there (src/app/api/map-frame).
    return [
      { source: "/((?!api/map-frame$).*)", headers: securityHeaders },
      // Uploaded files and photos: nothing in them may run. These headers win over the ones a Route
      // Handler sets, so the stricter rule has to stand here, after the general one.
      ...["/api/files/:id", "/api/member-photo", "/api/my-photo", "/api/person-photo/:id", "/api/vehicle-photo/:id"].map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox" }],
      })),
      // The mascot's recordings: the name changes with the words, so a phone keeps them.
      { source: "/voice/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // The address of an organiser link holds its key: other requests never repeat it (server logs).
      { source: "/add/:path*", headers: [{ key: "Referrer-Policy", value: "strict-origin" }] },
      { source: "/ride/:path*", headers: [{ key: "Referrer-Policy", value: "strict-origin" }] },
    ];
  },
};

export default nextConfig;
