import { AlertTriangle, ChevronDown, OctagonAlert } from "lucide-react";
import { cn } from "@/components/ui";

export interface AlertItem {
  critical: boolean;
  title: string;
  detail?: string | null;
}

/** One half of the badge: the icon of one kind, which shakes a little now and then (globals.css), and its number. */
function Count({ critical, count, label }: { critical: boolean; count: number; label: string }) {
  const Icon = critical ? OctagonAlert : AlertTriangle;
  return (
    <span className={cn("inline-flex items-center gap-1 px-2", critical ? "bg-brand-50 text-brand-700" : "bg-warning-50 text-warning-600")}>
      <Icon className="alert-shake size-3.5 shrink-0" aria-hidden="true" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * Every alert of a page in one line: one small badge with the number of clashes (red) and of things to
 * check (amber), then the most serious alert, cut to the line. One tap shows them all, with what to do.
 */
export function AlertBar({ items, clashes, checks, className, open = false }: { items: AlertItem[]; /** "1 clash", "2 to check": for screen readers. */ clashes: (n: number) => string; checks: (n: number) => string; className?: string; /** Open when there is a clash: only where the person decides about it (a form, an approval). */ open?: boolean }) {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => Number(b.critical) - Number(a.critical));
  const red = items.filter((i) => i.critical).length;
  const amber = items.length - red;
  return (
    <details open={open && red > 0} className={cn("group/alerts rounded-xl border border-line bg-surface text-sm", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-1.5 pl-2.5 pr-3 pointer-coarse:min-h-[44px] [&::-webkit-details-marker]:hidden">
        <span className="inline-flex h-6 shrink-0 divide-x divide-line overflow-hidden rounded-full border border-line text-xs font-bold tabular-nums">
          {red > 0 && <Count critical count={red} label={clashes(red)} />}
          {amber > 0 && <Count critical={false} count={amber} label={checks(amber)} />}
        </span>
        <span className={cn("min-w-0 flex-1 truncate font-semibold group-open/alerts:invisible", red ? "text-brand-700" : "text-ink-soft")}>{sorted[0].title}</span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 ease-out group-open/alerts:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <ul className="divide-y divide-line border-t border-line px-3">
        {sorted.map((i, k) => {
          const Icon = i.critical ? OctagonAlert : AlertTriangle;
          return (
            <li key={k} className="flex gap-2.5 py-2.5">
              <Icon className={cn("mt-0.5 size-4 shrink-0", i.critical ? "text-brand-600" : "text-warning-600")} aria-hidden="true" />
              <div className="min-w-0 break-words">
                <p className="font-semibold">{i.title}</p>
                {i.detail && <p className="mt-0.5 leading-relaxed text-muted">{i.detail}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
