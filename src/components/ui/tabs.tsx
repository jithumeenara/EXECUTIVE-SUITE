import Link from "next/link";

export type Tab = { key: string; label: string; href: string; count?: number };

/** Text tabs with a red line under the chosen one (മാസം / ആഴ്ച, കാലാവധി / year). */
export function Tabs({ label, tabs, current, line = false }: { label: string; tabs: Tab[]; current: string; line?: boolean }) {
  return (
    <nav className={`tabs${line ? " tabs-line" : ""}`} aria-label={label} data-swipe="tabs">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} replace scroll={false} aria-current={t.key === current ? "true" : undefined}>
          {t.label}
          {t.count ? <span className="tab-count">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
