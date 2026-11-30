"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME, APP_TAGLINE, APP_TAGLINE_EN } from "@/lib/config";
import { useLang } from "@/lib/data";

const svgProps = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: false,
};

function MicIcon() {
  return (
    <svg {...svgProps}>
      <rect x="9" y="2.5" width="6" height="12" rx="3" />
      <path d="M5 10.5v.5a7 7 0 0 0 14 0v-.5" />
      <path d="M12 18v3.5" />
      <path d="M8.5 21.5h7" />
    </svg>
  );
}

function LedgerIcon() {
  return (
    <svg {...svgProps}>
      <path d="M2.5 4.5h6a3.5 3.5 0 0 1 3.5 3.5v13a3 3 0 0 0-3-3H2.5z" />
      <path d="M21.5 4.5h-6A3.5 3.5 0 0 0 12 8v13a3 3 0 0 1 3-3h6.5z" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function Nav() {
  const path = usePathname();
  const h = useLang() === "hinglish";
  const LINKS = [
    { href: "/", label: "Home", Icon: MicIcon },
    { href: "/expenses", label: h ? "Hisaab" : "Expenses", Icon: LedgerIcon },
    { href: "/settings", label: "Settings", Icon: GearIcon },
  ];
  return (
    <>
      <aside className="sidebar" aria-label="Main">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden>₹</span>
          {APP_NAME}
        </Link>
        <nav className="side-links">
          {LINKS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className={path === href ? "active" : ""} aria-current={path === href ? "page" : undefined}>
              <span className="side-icon" aria-hidden>
                <Icon />
              </span>
              {label}
            </Link>
          ))}
        </nav>
        <div className="side-foot">
          <p className="side-tagline">{h ? APP_TAGLINE : APP_TAGLINE_EN}</p>
          <p className="muted small">{h ? "Har paisa, bas bolkar." : "Every rupee, just by voice."}</p>
        </div>
      </aside>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden>₹</span>
            {APP_NAME}
          </Link>
          <nav className="toplinks">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={path === l.href ? "active" : ""}
                aria-current={path === l.href ? "page" : undefined}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <nav className="tabbar" aria-label="Main">
        {LINKS.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className={path === href ? "active" : ""}
            aria-current={path === href ? "page" : undefined}
          >
            <span className="tab-icon" aria-hidden>
              <Icon />
            </span>
            <span className="tab-label">{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
