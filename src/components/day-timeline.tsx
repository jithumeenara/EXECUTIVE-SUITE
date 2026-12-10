import Link from "next/link";
import { AlertTriangle, Car, CheckCircle2, CircleHelp, MapPin, OctagonAlert } from "lucide-react";
import { Badge, cn } from "@/components/ui";
import type { DayPlan } from "@/server/day-plan";
import type { Gap, Issue } from "@/lib/conflicts";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS, mapsUrl } from "@/lib/labels";
import { formatDuration, formatTime } from "@/lib/time";

const gapStyle: Record<Gap["status"], { cls: string; icon: React.ReactNode; label: string }> = {
  ok: { cls: "border-success-50 bg-success-50 text-success-600", icon: <CheckCircle2 className="size-4" />, label: "On time" },
  tight: { cls: "border-warning-50 bg-warning-50 text-warning-600", icon: <AlertTriangle className="size-4" />, label: "Tight" },
  conflict: { cls: "border-brand-100 bg-brand-50 text-brand-700", icon: <OctagonAlert className="size-4" />, label: "Conflict" },
  unknown: { cls: "border-line bg-canvas text-ink-soft", icon: <CircleHelp className="size-4" />, label: "Travel not planned" },
};

const NOT_STARTED = ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"];

export function DayTimeline({ plan, canManage, now = new Date() }: { plan: DayPlan; canManage: boolean; now?: Date }) {
  const { programmes, analysis } = plan;
  if (programmes.length === 0) return null;

  return (
    <ol className="relative space-y-2">
      {programmes.map((p) => {
        const end = effectiveEnd({ officialEnd: p.officialEnd, expectedEnd: p.expectedEnd });
        const extended = p.expectedEnd && p.expectedEnd > p.officialEnd;
        const inactive = p.status === "CANCELLED" || p.status === "POSTPONED";
        const live = !inactive && p.officialStart <= now && end > now;
        const gap = analysis.gaps.find((g) => g.fromId === p.id);
        const next = gap ? programmes.find((x) => x.id === gap.toId) : undefined;
        const st = PROGRAMME_STATUS[p.status];
        const map = p.venue ? mapsUrl(p.venue) : null;
        // Delay carried forward from earlier stops (official times unchanged).
        const forecast = analysis.forecast[p.id];
        const late = forecast && forecast.lateMinutes > 0 && NOT_STARTED.includes(p.status) ? forecast : null;
        return (
          <li key={p.id}>
            <div
              className={cn(
                "flex gap-3 rounded-xl border p-3 sm:gap-4 sm:p-4",
                live ? "border-brand-200 bg-brand-50" : "border-line bg-surface",
                inactive && "opacity-60",
              )}
            >
              <div className="w-14 shrink-0 text-right sm:w-16">
                <div className={cn("font-bold tabular-nums", live && "text-brand-700")}>{formatTime(p.officialStart)}</div>
                <div className={cn("text-xs tabular-nums", extended ? "font-semibold text-brand-700" : "text-muted")}>
                  {formatTime(end)}
                  {extended && <span className="sr-only"> (extended)</span>}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                  <Link href={`/programmes/${p.id}`} className={cn("font-semibold hover:underline", inactive && "line-through")}>
                    {p.title}
                  </Link>
                  <span className="flex flex-wrap gap-1">
                    {late && <Badge tone="warning">Late by {formatDuration(late.lateMinutes)}</Badge>}
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  {p.venue ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5 text-brand-600" aria-hidden="true" />
                      {map ? (
                        <a href={map} target="_blank" rel="noreferrer" className="hover:underline">
                          {p.venue.name}
                        </a>
                      ) : (
                        p.venue.name
                      )}
                    </span>
                  ) : (
                    <span className="font-medium text-warning-600">No venue</span>
                  )}
                  {extended && <span className="font-medium text-brand-700">Running over (official end {formatTime(p.officialEnd)})</span>}
                  {late && (
                    <span className="font-medium text-warning-600">
                      Expected about {formatTime(late.start)}–{formatTime(late.end)}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {gap && next && <GapRow gap={gap} fromId={p.id} toId={next.id} canManage={canManage} />}
          </li>
        );
      })}
    </ol>
  );
}

function GapRow({ gap, fromId, toId, canManage }: { gap: Gap; fromId: string; toId: string; canManage: boolean }) {
  const s = gapStyle[gap.status];
  return (
    <div className="ml-[4.25rem] mt-2 sm:ml-20">
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm", s.cls)}>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          {s.icon}
          {s.label}
        </span>
        <span className="inline-flex items-center gap-1">
          <Car className="size-4" aria-hidden="true" />
          {gap.travelMinutes === null ? "Travel time unknown" : gap.travelMinutes === 0 ? "Same venue" : `Travel ${formatDuration(gap.travelMinutes)}`}
        </span>
        <span>{gap.availableMinutes >= 0 ? `${formatDuration(gap.availableMinutes)} free` : `Overlap ${formatDuration(-gap.availableMinutes)}`}</span>
        {gap.latestDeparture && gap.travelMinutes !== 0 && <span className="font-semibold">Leave by {formatTime(gap.latestDeparture)}</span>}
        <span className="ml-auto">
          {gap.journeyId ? (
            <Link href={`/travel/${gap.journeyId}`} className="font-semibold underline-offset-2 hover:underline">
              View journey
            </Link>
          ) : (
            canManage &&
            gap.travelMinutes !== 0 && (
              <Link href={`/travel/new?from=${fromId}&to=${toId}`} className="font-semibold underline-offset-2 hover:underline">
                Plan travel
              </Link>
            )
          )}
        </span>
      </div>
    </div>
  );
}

export function IssueList({ issues, limit }: { issues: Issue[]; limit?: number }) {
  if (issues.length === 0) return null;
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));
  const shown = limit ? sorted.slice(0, limit) : sorted;
  return (
    <ul className="space-y-2">
      {shown.map((i, idx) => (
        <li
          key={`${i.kind}-${idx}`}
          className={cn(
            "flex gap-3 rounded-lg border px-3 py-2.5 text-sm",
            i.severity === "critical" ? "border-brand-100 bg-brand-50 text-brand-700" : "border-warning-50 bg-warning-50 text-warning-600",
          )}
        >
          {i.severity === "critical" ? <OctagonAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
          <div>
            <p className="font-semibold">{i.message}</p>
            {i.suggestion && <p className="mt-0.5 opacity-90">{i.suggestion}</p>}
          </div>
        </li>
      ))}
      {limit && issues.length > limit && <li className="text-sm text-muted">+ {issues.length - limit} more</li>}
    </ul>
  );
}
