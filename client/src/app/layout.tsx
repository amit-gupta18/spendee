import type { Metadata, Viewport } from "next";
import { Nav } from "@/components/Nav";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: `${APP_NAME}: voice expense tracker`,
  description: `${APP_NAME}: ${APP_TAGLINE} Voice-first expense tracking in Hinglish for students and young earners.`,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf7f0" },
    { media: "(prefers-color-scheme: dark)", color: "#16130f" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <Nav />
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
