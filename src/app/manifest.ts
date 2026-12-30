import type { MetadataRoute } from "next";

// A phone installs the app only with these icons; an iPhone shows alerts only for an app added to the home
// screen. Android cuts the "maskable" one to its own shape.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Executive Suite",
    short_name: "Executive Suite",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
