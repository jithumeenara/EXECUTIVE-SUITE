import type { MetadataRoute } from "next";

// An iPhone shows alerts only for an app added to the home screen, which needs this file.
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Executive Suite", short_name: "Executive Suite", start_url: "/", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff" };
}
