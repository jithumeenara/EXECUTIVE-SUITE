import Link from "next/link";
import { AlertTriangle, Car, CheckCircle2, ChevronDown, CircleHelp, MapPin, OctagonAlert } from "lucide-react";
import { Badge, cn } from "@/components/ui";
import type { DayPlan } from "@/server/day-plan";
import type { Gap, Issue } from "@/lib/conflicts";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS, mapsUrl } from "@/lib/labels";
import { formatTime } from "@/lib/time";
import { durationText, issueText } from "@/lib/issue-text";
import { fmt, type Locale } from "@/i18n";
import { dictionaryFor, getLocale } from "@/i18n/server";
import type { Dictionary } from "@/i18n/dictionaries/en";

const gapStyle: Record<Gap["status"], { cls: string; icon: React.ReactNode; label: keyof Dictionary["timeline"] }> = {
  ok: { cls: "border-success-50 bg-success-50 text-success-600", icon: <CheckCircle2 className="size-4" />, label: "onTime" },
  tight: { cls: "border-warning-50 bg-warning-50 text-warning-600", icon: <AlertTriangle className="size-4" />, label: "tight" },
  conflict: { cls: "border-brand-100 bg-brand-50 text-brand-700", icon: <OctagonAlert className="size-4" />, label: "conflict" },
  unknown: { cls: "border-line bg-canvas text-ink-soft", icon: <CircleHelp className="size-4" />, label: "unknown" },
};

/** Hides the browser's own marker on <summary> (a chevron is drawn instead). */
const SUMMARY = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";

const NOT_STARTED = ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"];

export async function DayTimeline({ plan, canManage, now = new Date() }: { plan: DayPlan; canManage: boolean; now?: Date }) {
  const { programmes, analysis } = plan;
  if (programmes.length === 0) return null;
  const locale = await getLocale();
  const t = dictionaryFor(locale);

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
                  {extended && <span className="sr-only"> {t.timeline.extended}</span>}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                  <Link href={`/programmes/${p.id}`} className={cn("font-semibold hover:underline", inactive && "line-through")}>
                    {p.title}
                  </Link>
                  <span className="flex flex-wrap gap-1">
                    {late && <Badge tone="warning">{fmt(t.timeline.lateBy, { time: durationText(late.lateMinutes, locale) })}</Badge>}
                    <Badge tone={st.tone}>{t.status[p.status]}</Badge>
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
                    <span className="font-medium text-warning-600">{t.timeline.noVenue}</span>
                  )}
                  {extended && <span className="font-medium text-brand-700">{fmt(t.timeline.runningOver, { time: formatTime(p.officialEnd) })}</span>}
                  {late && (
                    <span className="font-medium text-warning-600">
                      {fmt(t.timeline.expected, { from: formatTime(late.start), to: formatTime(late.end) })}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {gap && next && <GapRow gap={gap} fromId={p.id} toId={next.id} canManage={canManage} t={t} locale={locale} />}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The travel between two programmes: one line (status, travel time, leave-by); tap to open the
 * rest (free time or overlap, and the journey link).
 */
function GapRow({ gap, fromId, toId, canManage, t, locale }: { gap: Gap; fromId: string; toId: string; canManage: boolean; t: Dictionary; locale: Locale }) {
  const s = gapStyle[gap.status];
  const d = (m: number) => durationText(m, locale);
  const travel = gap.travelMinutes === null ? t.timeline.travelUnknown : gap.travelMinutes === 0 ? t.timeline.sameVenue : fmt(t.timeline.travel, { time: d(gap.travelMinutes) });
  const leave = gap.leaveBy && gap.travelMinutes !== 0 ? fmt(t.timeline.leaveBy, { time: formatTime(gap.leaveBy) }) : null;
  const link = gap.journeyId
    ? { href: `/travel/${gap.journeyId}`, label: t.timeline.viewJourney }
    : canManage && gap.travelMinutes !== 0
      ? { href: `/travel/new?from=${fromId}&to=${toId}`, label: t.timeline.planTravel }
      : null;
  return (
    <details className={cn("group ml-[4.25rem] mt-2 rounded-lg border text-sm sm:ml-20", s.cls)}>
      <summary className={cn(SUMMARY, "flex min-h-10 items-center gap-2 px-3 py-1.5")}>
        <span className="shrink-0" aria-hidden="true">
          {s.icon}
        </span>
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold">{t.timeline[s.label]}</span>
          <span className="font-medium"> · {travel}</span>
          {leave && <span className="font-semibold"> · {leave}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-current/10 px-3 py-2">
        <span className="inline-flex items-center gap-1">
          <Car className="size-4" aria-hidden="true" />
          {travel}
        </span>
        <span>{gap.availableMinutes >= 0 ? fmt(t.timeline.free, { time: d(gap.availableMinutes) }) : fmt(t.timeline.overlap, { time: d(-gap.availableMinutes) })}</span>
        {link && (
          <Link href={link.href} className="ml-auto font-semibold underline underline-offset-2">
            {link.label}
          </Link>
        )}
      </div>
    </details>
  );
}

/**
 * Alerts: each is one line (its title); tap to open what to do. Worded in the chosen language
 * from the issue's facts (src/lib/issue-text.ts). Clashes first.
 */
export async function IssueList({ issues, limit, expanded = false }: { issues: Issue[]; limit?: number; /** Printed sheets: every alert open, titles not cut. */ expanded?: boolean }) {
  if (issues.length === 0) return null;
  const locale = await getLocale();
  const t = dictionaryFor(locale);
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));
  const shown = limit ? sorted.slice(0, limit) : sorted;
  return (
    <ul className="space-y-2">
      {shown.map((i, idx) => {
        const text = issueText(i, locale);
        const critical = i.severity === "critical";
        return (
          <li key={`${i.kind}-${idx}`}>
            <details open={expanded || undefined} className={cn("group rounded-lg border text-sm", critical ? "border-brand-100 bg-brand-50 text-brand-700" : "border-warning-50 bg-warning-50 text-warning-600")}>
              <summary className={cn(SUMMARY, "flex min-h-11 items-center gap-2.5 px-3 py-2")}>
                {critical ? <OctagonAlert className="size-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />}
                <span className={cn("min-w-0 flex-1 font-semibold", !expanded && "truncate")}>{text.title}</span>
                <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="border-t border-current/10 px-3 py-2 pl-[2.375rem] leading-relaxed text-ink-soft">{text.detail}</p>
            </details>
          </li>
        );
      })}
      {limit && issues.length > limit && <li className="px-1 text-sm text-muted">{fmt(t.alerts.more, { count: issues.length - limit })}</li>}
    </ul>
  );
}
