"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { MORE_ITEMS, NAV, navKeyFor, under } from "./nav-items";

/**
 * Phone: the bottom bar of five (12 px labels so all fit at 360 px), with a marker that slides to
 * the place opened. From 1024 px: a side bar with the office's name on top, the four places, the
 * five pages of കൂടുതൽ listed directly, and the language switch at the foot.
 */
export function MainNav({ brand, extra }: { brand?: ReactNode; extra?: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const current = navKeyFor(path);
  const index = NAV.findIndex((i) => i.key === current);
  return (
    <nav className="main-nav" aria-label={t.nav.main} style={{ "--i": index } as CSSProperties}>
      {brand ? <div className="nav-brand">{brand}</div> : null}
      <span className="nav-mark" aria-hidden="true" data-on={index >= 0 || undefined} />
      {NAV.map((item) => (
        <Link key={item.key} href={item.href} className={item.key === "more" ? "nav-more" : undefined} aria-current={item.key === current ? "page" : undefined}>
          <Icon name={item.icon} />
          <span>{t.nav[item.key]}</span>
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
