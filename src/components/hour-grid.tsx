// Hour grid for the calendar's day and week views (server component, no client JS).
// Programmes are placed by time; travel between them is shaded behind; programmes involved in a
// conflict get a red (critical) or amber (warning) marker. Positions are visual only: each column
// is also an ordered list, so screen readers get the schedule in time order.
import Link from "next/link";
import { ProgrammeLink } from "@/components/programme-link";
import { AlertTriangle, CarFront, OctagonAlert } from "lucide-react";
import { cn } from "@/components/ui";
import { effectiveEnd, type DayAnalysis, type PlanJourney } from "@/lib/conflicts";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatDuration, formatTime, istDayRange, minutesBetween } from "@/lib/time";

export interface GridDay {
  key: string;
  label: string;
  analysis: DayAnalysis;
  journeys: PlanJourney[];
  isToday: boolean;
}

const DEFAULT_FROM = 6;
const DEFAULT_TO = 22;

/** Minutes after IST midnight of `dayKey`, clamped to the day. */
function minuteOfDay(dayKey: string, d: Date) {
  return Math.min(24 * 60, Math.max(0, minutesBetween(istDayRange(dayKey).start, d)));
}

/** Hours shown: 06–22, widened to fit anything earlier or later. */
export function hourRange(days: GridDay[]): [number, number] {
  let from = DEFAULT_FROM;
  let to = DEFAULT_TO;
  for (const d of days) {
    for (const p of d.analysis.programmes) {
      from = Math.min(from, Math.floor(minuteOfDay(d.key, p.start) / 60));
      to = Math.max(to, Math.ceil(minuteOfDay(d.key, effectiveEnd(p)) / 60));
    }
    for (const j of d.journeys) {
      from = Math.min(from, Math.floor(minuteOfDay(d.key, j.departAt) / 60));
      to = Math.max(to, Math.ceil(minuteOfDay(d.key, j.arriveAt) / 60));
    }
  }
  return [from, Math.max(to, from + 1)];
}

/** Side-by-side lanes for programmes that overlap in time. */
function lanes<T extends { from: number; to: number }>(items: T[]): (T & { lane: number; lanes: number })[] {
  const sorted = [...items].sort((a, b) => a.from - b.from);
  const out: (T & { lane: number; lanes: number })[] = [];
  let cluster: (T & { lane: number; lanes: number })[] = [];
  let clusterEnd = -1;
  const close = () => {
    const n = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) c.lanes = n;
    cluster = [];
  };
  for (const it of sorted) {
    if (it.from >= clusterEnd) close();
    const used = new Set(cluster.filter((c) => c.to > it.from).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    const placed = { ...it, lane, lanes: 1 };
    cluster.push(placed);
    out.push(placed);
    clusterEnd = Math.max(clusterEnd, it.to);
  }
  close();
  return out;
}

const STATUS_STYLE: Record<string, string> = {
  DRAFT: "border-line-strong bg-canvas text-ink-soft",
  PLANNED: "border-info-600/40 bg-info-50 text-ink",
  CONFIRMED: "border-success-600/40 bg-success-50 text-ink",
  EN_ROUTE: "border-warning-600/40 bg-warning-50 text-ink",
  ONGOING: "border-brand-600/50 bg-brand-50 text-ink",
  COMPLETED: "border-line bg-surface text-muted",
  CANCELLED: "border-line bg-surface text-muted line-through",
  POSTPONED: "border-line bg-surface text-muted",
};

export function HourGrid({ days, hourPx = 56, now = new Date(), compact = false }: { days: GridDay[]; hourPx?: number; now?: Date; compact?: boolean }) {
  const [from, to] = hourRange(days);
  const height = (to - from) * hourPx;
  const y = (min: number) => ((min - from * 60) / 60) * hourPx;
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);

  return (
    <div className="flex">
      {/* Hour labels */}
      <div className="relative w-11 shrink-0" style={{ height: height + (days.length > 1 ? 0 : 0) }} aria-hidden="true">
        {hours.map((h) => (
          <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted" style={{ top: (h - from) * hourPx }}>
            {String(h).padStart(2, "0")}:00
          </span>
        ))}
      </div>
      <div className={cn("grid min-w-0 flex-1 gap-px", days.length > 1 && "bg-line")} style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((d) => {
          const severity = new Map<string, "critical" | "warning">();
          for (const i of d.analysis.issues) for (const id of i.programmeIds) if (severity.get(id) !== "critical") severity.set(id, i.severity);
          const blocks = lanes(
            d.analysis.programmes.map((p) => ({ p, from: minuteOfDay(d.key, p.start), to: Math.max(minuteOfDay(d.key, effectiveEnd(p)), minuteOfDay(d.key, p.start) + 15) })),
          );
          const nowMin = d.isToday ? minuteOfDay(d.key, now) : null;
          return (
            <section key={d.key} aria-label={d.label} className="relative bg-surface" style={{ height }}>
              {/* hour lines */}
              {hours.map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-line" style={{ top: (h - from) * hourPx }} aria-hidden="true" />
              ))}
              {/* travel, shaded behind */}
              {d.journeys.map((j) => {
                const top = y(minuteOfDay(d.key, j.departAt));
                const h = Math.max(y(minuteOfDay(d.key, j.arriveAt)) - top, 6);
                return (
                  <Link
                    key={j.id}
                    href={`/travel/${j.id}`}
                    className="absolute inset-x-0 z-0 flex items-start justify-end overflow-hidden bg-[repeating-linear-gradient(135deg,var(--color-canvas)_0_6px,var(--color-line)_6px_8px)] px-1.5 text-[11px] font-medium text-ink-soft hover:bg-line"
                    style={{ top, height: h }}
                    aria-label={`Travel ${formatTime(j.departAt)} to ${formatTime(j.arriveAt)}`}
                  >
                    {h >= 18 && !compact && (
                      <span className="flex items-center gap-1 rounded bg-surface/90 px-1">
                        <CarFront className="size-3" aria-hidden="true" />
                        {formatDuration(j.travelMinutes)}
                      </span>
                    )}
                  </Link>
                );
              })}
              {/* programmes */}
              <ol>
                {blocks.map(({ p, from: f, to: t, lane, lanes: n }) => {
                  const sev = severity.get(p.id);
                  const top = y(f);
                  const h = Math.max(y(t) - top - 2, 20);
                  return (
                    <li key={p.id} className="absolute z-10" style={{ top: top + 1, height: h, left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}>
                      <ProgrammeLink
                        id={p.id}
                        className={cn(
                          "flex h-full flex-col overflow-hidden rounded-md border-l-4 border px-1.5 py-1 text-xs shadow-sm hover:brightness-95",
                          STATUS_STYLE[p.status],
                          sev === "critical" && "ring-2 ring-brand-600",
                          sev === "warning" && "ring-2 ring-warning-600",
                        )}
                        aria-label={`${formatTime(p.start)}–${formatTime(effectiveEnd(p))} ${p.title}, ${PROGRAMME_STATUS[p.status].label}${sev ? `, ${sev === "critical" ? "conflict" : "warning"}` : ""}`}
                      >
                        <span className="flex items-center gap-1 font-semibold tabular-nums">
                          {sev === "critical" && <OctagonAlert className="size-3 shrink-0 text-brand-600" aria-hidden="true" />}
                          {sev === "warning" && <AlertTriangle className="size-3 shrink-0 text-warning-600" aria-hidden="true" />}
                          {formatTime(p.start)}
                        </span>
                        <span className={cn("font-medium", compact ? "line-clamp-2" : "line-clamp-3")}>{p.title}</span>
                        {!compact && h > 56 && p.venueName && <span className="truncate text-muted">{p.venueName}</span>}
                      </ProgrammeLink>
                    </li>
                  );
                })}
              </ol>
              {nowMin !== null && nowMin >= from * 60 && nowMin <= to * 60 && (
                <div className="absolute inset-x-0 z-20 border-t-2 border-brand-600" style={{ top: y(nowMin) }} aria-hidden="true">
                  <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-brand-600" />
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
