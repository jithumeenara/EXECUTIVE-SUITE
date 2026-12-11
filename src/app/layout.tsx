import type { Metadata, Viewport } from "next";
import { Anek_Malayalam, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
// Anek Malayalam (the user's choice): Malayalam letters everywhere, and the whole page when മ is chosen.
const malayalam = Anek_Malayalam({ variable: "--font-ml", subsets: ["malayalam", "latin"], display: "swap", weight: "variable" });

export const metadata: Metadata = {
  title: { default: "Executive Suite", template: "%s · Executive Suite" },
  description: "Executive daily schedule, programme monitoring and journey coordination.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Executive Suite", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${malayalam.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
