import type { MetadataRoute } from "next";

// Lets the app be added to a phone's Home Screen (needed for alerts on iPhone, iOS 16.4+). No data.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Executive Suite",
    short_name: "Executive Suite",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f7f9",
    theme_color: "#c8102e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
