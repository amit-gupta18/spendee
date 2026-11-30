import type { Metadata, Viewport } from "next";
import { Nav } from "@/components/Nav";
import { APP_NAME, APP_TAGLINE_EN } from "@/lib/config";
import "@/styles/tokens.css";
import "@/styles/primitives.css";
import "@/styles/shell.css";
import "@/styles/home.css";
import "@/styles/hisaab.css";

export const metadata: Metadata = {
  title: `${APP_NAME}: voice expense tracker`,
  description: `${APP_NAME}: ${APP_TAGLINE_EN} Voice-first expense tracking in English or Hinglish for students and young earners.`,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5efe0" },
    { media: "(prefers-color-scheme: dark)", color: "#15120d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        {/* Loaded by the browser, not at build time: next/font's build-time fetch breaks Docker/CI builds. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" />
      </head>
      <body>
        <Nav />
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
