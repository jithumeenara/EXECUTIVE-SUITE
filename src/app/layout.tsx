import type { Metadata, Viewport } from "next";
import { Anek_Malayalam } from "next/font/google";
import { INSTALL_SCRIPT } from "@/lib/install";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";
// Shared parts after the tokens: its @layer blocks join the layers that globals.css declares.
import "./ui.css";
import "./programme.css";
import "./trip.css";
import "./calendar.css";

// Anek Malayalam for every word, English included, as in the prototypes.
const anek = Anek_Malayalam({ variable: "--font-ml", subsets: ["malayalam", "latin"], display: "swap", weight: "variable" });

export const metadata: Metadata = {
  title: { default: "Executive Suite", template: "%s · Executive Suite" },
  description: "Programmes, travel and constituency funds for the office.",
  appleWebApp: { capable: true, title: "Executive Suite", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15171b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script sets data-theme before React starts, so the attribute may differ from the server's.
    <html lang="en" className={anek.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
