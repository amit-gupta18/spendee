"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/config";

const LINKS = [
  { href: "/", label: "Home", icon: "🎙️" },
  { href: "/expenses", label: "Hisaab", icon: "📒" },
  { href: "/settings", label: "Settings", icon: "⚙️" },
];

export function Nav() {
  const path = usePathname();
  return (
    <>
      <header className="topbar">
        <Link href="/" className="brand">
          <span className="brand-mark">₹</span>
          {APP_NAME}
        </Link>
        <nav className="toplinks">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={path === l.href ? "active" : ""}>
              {l.label}
            </Link>
          ))}
        </nav>
      </header>
      <nav className="tabbar" aria-label="Main">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={path === l.href ? "active" : ""}>
            <span aria-hidden>{l.icon}</span>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
