import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Card, buttonClass, cn } from "@/components/ui";
import { QuerySelect } from "@/components/pickers";
import { fmt, type Locale } from "@/i18n";
import { monthName } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { istMonthRange } from "@/lib/time";
import { monthKeyShift } from "@/server/reports";

export type R = Dictionary["reports"];

/** "45 min", "1 h 05 min" in the chosen language; "–" when there is nothing. */
export function minutesText(minutes: number | null | undefined, t: R): string {
  if (minutes == null || !Number.isFinite(minutes)) return "–";
  const m = Math.round(Math.abs(minutes));
  const sign = minutes < 0 ? "-" : "";
  if (m < 60) return sign + fmt(t.min, { n: m });
  const h = Math.floor(m / 60);
  return sign + (m % 60 ? fmt(t.hoursMin, { h, m: String(m % 60).padStart(2, "0") }) : fmt(t.hours, { h }));
}

/** Short month name for a bar label: "Dec". */
export function monthShort(key: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "ml" ? "ml-IN" : "en-IN", { timeZone: "UTC", month: "short" }).format(new Date(Date.UTC(+key.slice(0, 4), +key.slice(5) - 1, 1)));
}

const TABS = [
  { key: "summary", href: "/reports", month: true },
  { key: "programmes", href: "/reports/programmes", month: false },
  { key: "travel", href: "/reports/travel", month: true },
  { key: "expenses", href: "/reports/expenses", month: true },
  { key: "answers", href: "/reports/answers", month: true },
  { key: "day", href: "/reports/day", month: false },
] as const;

/** The reports as one row of tabs that scrolls sideways on a phone. */
export function ReportTabs({ active, exec, month, t }: { active: (typeof TABS)[number]["key"]; exec: string; month?: string; t: R }) {
  return (
    <nav aria-label={t.navLabel} className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 print:hidden sm:mx-0 sm:px-0">
      {TABS.map((tab) => {
        const qs = new URLSearchParams({ exec });
        if (tab.month && month) qs.set("month", month);
        return (
          <Link
            key={tab.key}
            href={`${tab.href}?${qs.toString()}`}
            aria-current={tab.key === active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-sm font-semibold transition-colors pointer-coarse:min-h-[44px]",
              tab.key === active ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-soft hover:border-line-strong",
            )}
          >
            {t.tabs[tab.key]}
          </Link>
        );
      })}
    </nav>
  );
}

/** Previous / next month and the executive picker. */
export function MonthBar({ path, monthKey, exec, executives, locale, t }: { path: string; monthKey: string; exec: string; executives: { id: string; name: string }[]; locale: Locale; t: R }) {
  const month = istMonthRange(monthKey);
  const href = (key: string) => `${path}?month=${key}&exec=${exec}`;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Link href={href(monthKeyShift(month.year, month.month, -1))} className={buttonClass("secondary", "sm")} aria-label={t.prevMonth}>
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Link>
      <span className="min-w-36 text-center font-semibold">{monthName(month.year, month.month, locale)}</span>
      <Link href={href(monthKeyShift(month.year, month.month, 1))} className={buttonClass("secondary", "sm")} aria-label={t.nextMonth}>
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
      {executives.length > 1 && <QuerySelect param="exec" value={exec} label={t.executive} options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
    </div>
  );
}

/** A row of big numbers. */
export function Figures({ label, items }: { label: string; items: { label: string; value: ReactNode }[] }) {
  return (
    <section aria-label={label} className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s) => (
        <Card key={s.label}>
          <div className="p-4 sm:p-5">
            <div className="text-sm text-muted">{s.label}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-brand-700 sm:text-2xl">{s.value}</div>
          </div>
        </Card>
      ))}
    </section>
  );
}

/** Rows that read well on a 360 px phone: a name, then small labelled values in a grid. */
export function StatRows({ rows, columns = 3 }: { rows: { key: string; name: ReactNode; cells: { label: string; value: ReactNode }[] }[]; columns?: 2 | 3 | 4 }) {
  const grid = columns === 2 ? "grid-cols-2" : columns === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3";
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.key} className="py-3">
          <p className="mb-1.5 break-words font-semibold">{r.name}</p>
          <dl className={cn("grid gap-2 text-sm", grid)}>
            {r.cells.map((c) => (
              <div key={c.label}>
                <dt className="text-xs text-muted">{c.label}</dt>
                <dd className="font-medium tabular-nums">{c.value}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** One horizontal bar per row (a share of the biggest), with the number written beside it. */
export function BarList({ rows, label }: { rows: { key: string; name: string; value: number; text: string; note?: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words font-medium">
              {r.name}
              {r.note && <span className="ml-2 text-xs text-muted">{r.note}</span>}
            </span>
            <span className="shrink-0 font-bold tabular-nums text-brand-700">{r.text}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-line/70" aria-hidden="true">
            <div className="h-2 rounded-full bg-brand-600" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Link-styled download button. */
export const downloadClass = buttonClass("secondary", "sm");
