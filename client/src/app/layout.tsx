import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Nav } from "@/components/Nav";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import "@/styles/tokens.css";
import "@/styles/primitives.css";
import "@/styles/shell.css";
import "@/styles/home.css";
import "@/styles/hisaab.css";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800", "900"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: `${APP_NAME}: voice expense tracker`,
  description: `${APP_NAME}: ${APP_TAGLINE} Voice-first expense tracking in Hinglish for students and young earners.`,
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
    <html lang="en-IN" className={inter.variable}>
      <body>
        <Nav />
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
