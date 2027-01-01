"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import type { HomeView } from "@/lib/home-view";
import { MORE_ITEMS, NAV, navKeyFor, noBar, under } from "./nav-items";

/**
 * Phone: the bottom bar of five (12 px labels so all fit at 360 px), with a marker that slides to
 * the place opened. From 1024 px: a side bar with the office's name on top, the four places, the
 * five pages of കൂടുതൽ listed directly, and the language switch at the foot.
 */
export function MainNav({ brand, extra, home = "today" }: { brand?: ReactNode; extra?: ReactNode; /** What the first place opens (Settings): its name follows. */ home?: HomeView }) {
  const t = useT();
  const path = usePathname();
  const current = navKeyFor(path);
  const index = NAV.findIndex((i) => i.key === current);
  return (
    <nav className="main-nav" aria-label={t.nav.main} data-away={noBar(path) ? "" : undefined} style={{ "--i": index } as CSSProperties}>
      {brand ? <div className="nav-brand">{brand}</div> : null}
      <span className="nav-mark" aria-hidden="true" data-on={index >= 0 || undefined}>
        <svg viewBox="0 0 96 18" preserveAspectRatio="none">
          <path d="M0 18C20 18 24 1 48 1S76 18 96 18" />
        </svg>
      </span>
      {NAV.map((item) => (
        <Link key={item.key} href={item.href} className={item.key === "more" ? "nav-more" : undefined} aria-current={item.key === current ? "page" : undefined}>
          <Icon name={item.icon} />
          <span>{item.key === "today" && home === "dashboard" ? t.dash.home : t.nav[item.key]}</span>
        </Link>
      ))}
      <div className="nav-group">
        <p className="nav-group-title">{t.nav.more}</p>
        {MORE_ITEMS.map((item) => (
          <Link key={item.key} href={item.href} aria-current={under(path, item.href) ? "page" : undefined}>
            <Icon name={item.icon} />
            <span>{t.more[item.key]}</span>
          </Link>
        ))}
      </div>
      {extra ? <div className="nav-extra">{extra}</div> : null}
    </nav>
  );
}
