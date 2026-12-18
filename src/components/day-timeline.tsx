import Link from "next/link";
import { ProgrammeLink } from "@/components/programme-link";
import { AlertTriangle, Car, CheckCircle2, ChevronDown, CircleHelp, Coffee, MapPin, OctagonAlert } from "lucide-react";
import { AlertBar } from "@/components/alert-bar";
import { Badge, cn } from "@/components/ui";
import type { DayPlan } from "@/server/day-plan";
import type { Gap, Issue } from "@/lib/conflicts";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS, directionsUrl, mapsUrl } from "@/lib/labels";
import { placePair } from "@/lib/day-gap";
import { GapEditor } from "@/app/(app)/programmes/gap-editor";
import { mapsReady } from "@/server/google-maps";
import { formatTime, istDateKey, toInputDateTime } from "@/lib/time";
import { gapFixes } from "@/lib/gap-fixes";
import { shortDay } from "@/i18n/dates";
import { JourneyCars, hasCar } from "@/components/journey-cars";
import { durationText, issueText } from "@/lib/issue-text";
import { fmt, type Locale } from "@/i18n";
import { dictionaryFor, getLocale } from "@/i18n/server";
import type { Dictionary } from "@/i18n/dictionaries/en";

/** The colour is on the icon and the first words only; the line itself is quiet. */
const gapStyle: Record<Gap["status"], { cls: string; icon: React.ReactNode; label: keyof Dictionary["timeline"] }> = {
  ok: { cls: "text-success-600", icon: <CheckCircle2 className="size-4" />, label: "onTime" },
  tight: { cls: "text-warning-600", icon: <AlertTriangle className="size-4" />, label: "tight" },
  conflict: { cls: "text-brand-700", icon: <OctagonAlert className="size-4" />, label: "conflict" },
  unknown: { cls: "text-ink-soft", icon: <CircleHelp className="size-4" />, label: "unknown" },
};

/** Hides the browser's own marker on <summary> (a chevron is drawn instead). */
const SUMMARY = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";

const NOT_STARTED = ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"];

export async function DayTimeline({ plan, canManage, now = new Date() }: { plan: DayPlan; canManage: boolean; now?: Date }) {
  const { programmes, analysis } = plan;
  // Trips between two neighbours are shown in the travel row between them; every other trip (to the
  // first programme, home after the last) has its own place in the day.
  const between = new Set(analysis.gaps.map((g) => g.journeyId));
  const loose = plan.journeys.filter((j) => !between.has(j.id));
  const entries = [...programmes.map((p) => ({ at: p.officialStart, programme: p, journey: null })), ...loose.map((j) => ({ at: j.actualDeparture ?? j.plannedDeparture, programme: null, journey: j }))].sort((a, b) => a.at.getTime() - b.at.getTime());
  if (entries.length === 0) return null;
  const locale = await getLocale();
  const t = dictionaryFor(locale);

  return (
    // A rail with one dot per programme (a car for a trip): time on the left, the programme on the
    // right, and the travel to the next one as a single line under it, with its driver. Flat rows, no box inside a box.
    <ol>
      {entries.map(({ programme: p, journey }, i) => {
        const last = i === entries.length - 1;
        const rail = entries.length > 1 && <span className={cn("absolute w-px bg-line-strong", i === 0 ? "top-4" : "top-0", last ? "h-4" : "bottom-0")} />;
        if (!p) return <JourneyRow key={journey.id} journey={journey} day={programmes[0]?.officialStart ?? journey.plannedDeparture} rail={rail} last={last} t={t} locale={locale} />;
        const end = effectiveEnd({ officialEnd: p.officialEnd, expectedEnd: p.expectedEnd });
        const extended = p.expectedEnd && p.expectedEnd > p.officialEnd;
        const inactive = p.status === "CANCELLED" || p.status === "POSTPONED";
        const live = !inactive && p.officialStart <= now && end > now;
        const done = p.status === "COMPLETED";
        const gap = analysis.gaps.find((g) => g.fromId === p.id);
        const next = gap ? programmes.find((x) => x.id === gap.toId) : undefined;
        const st = PROGRAMME_STATUS[p.status];
        const map = p.venue ? mapsUrl(p.venue) : null;
        // Delay carried forward from earlier stops (official times unchanged).
        const forecast = analysis.forecast[p.id];
        const late = forecast && forecast.lateMinutes > 0 && NOT_STARTED.includes(p.status) ? forecast : null;
        return (
          <li key={p.id} className="grid grid-cols-[3.25rem_1.25rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[3.75rem_1.5rem_minmax(0,1fr)] sm:gap-x-3">
            <div className="pt-3 text-right">
              <div className={cn("text-[15px] font-bold leading-5 tabular-nums", live && "text-brand-700", inactive && "font-semibold text-muted")}>{formatTime(p.officialStart)}</div>
              <div className={cn("text-xs leading-5 tabular-nums", extended ? "font-semibold text-brand-700" : "text-muted")}>
                {formatTime(end)}
                {extended && <span className="sr-only"> {t.timeline.extended}</span>}
              </div>
            </div>
            <div className="relative flex justify-center" aria-hidden="true">
              {rail}
              <span
                className={cn(
                  "relative mt-[0.95rem] size-3 rounded-full ring-4 ring-surface",
                  live ? "bg-brand-600" : done ? "bg-success-600" : inactive ? "bg-line-strong" : "border-2 border-ink-soft bg-surface",
                )}
              />
            </div>
            <div className={cn("min-w-0", last ? "pb-1" : "pb-4")}>
              {/* Cancelled or postponed: muted and struck through (no opacity, so the text keeps its contrast). */}
              <div className={cn("rounded-xl px-3 py-2.5", live && "bg-brand-50")}>
                <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                  <ProgrammeLink id={p.id} className={cn("min-w-0 font-semibold leading-snug hover:underline", inactive && "text-muted line-through")}>
                    {p.title}
                  </ProgrammeLink>
                  {/* Only statuses worth noticing; "Planned" is the normal case. The delay shows as "Expected about …". */}
                  {p.status !== "PLANNED" && <Badge tone={st.tone}>{t.status[p.status]}</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  {p.masked ? null : p.venue ? (
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <MapPin className="size-3.5 shrink-0 text-brand-600" aria-hidden="true" />
                      {map ? (
                        <a href={map} target="_blank" rel="noreferrer" className="truncate hover:underline">
                          {p.venue.name}
                        </a>
                      ) : (
                        <span className="truncate">{p.venue.name}</span>
                      )}
                    </span>
                  ) : (
                    <span className="font-medium text-warning-600">{t.timeline.noVenue}</span>
                  )}
                  {extended && <span className="font-medium text-brand-700">{fmt(t.timeline.runningOver, { time: formatTime(p.officialEnd) })}</span>}
                  {late && (
                    <span className="font-medium text-warning-600">
                      {fmt(t.timeline.expected, { from: formatTime(late.start), to: formatTime(late.end) })} · {fmt(t.timeline.lateBy, { time: durationText(late.lateMinutes, locale) })}
                    </span>
                  )}
                </div>
              </div>
              {gap && next && <GapRow gap={gap} from={p} to={next} canManage={canManage} t={t} locale={locale} />}
              <Cars journey={gap?.journeyId ? plan.journeys.find((j) => j.id === gap.journeyId) : undefined} t={t} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type DayJourney = DayPlan["journeys"][number];

function Cars({ journey, t }: { journey: DayJourney | undefined; t: Dictionary }) {
  if (!journey?.segments.some(hasCar)) return null;
  return (
    <div className="mt-2 px-3">
      <JourneyCars journey={journey} t={t} />
    </div>
  );
}

/** A trip that is not between two programmes: to the first one, home after the last, or on its own. */
function JourneyRow({ journey: j, day, rail, last, t, locale }: { journey: DayJourney; day: Date; rail: React.ReactNode; last: boolean; t: Dictionary; locale: Locale }) {
  const depart = j.actualDeparture ?? j.plannedDeparture;
  const arrive = j.actualArrival ?? j.plannedArrival;
  const under = j.status === "IN_PROGRESS";
  const how = [...new Set(j.segments.map((s) => [t.staffDay.modes[s.mode], s.reference].filter(Boolean).join(" ")))].join(" + ");
  // Left the evening before, or arrives after midnight: say which day.
  const other = (d: Date) => istDateKey(d) !== istDateKey(day) && <div className="text-xs leading-5 text-muted">{shortDay(d, locale)}</div>;
  return (
    <li className="grid grid-cols-[3.25rem_1.25rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[3.75rem_1.5rem_minmax(0,1fr)] sm:gap-x-3">
      <div className="pt-3 text-right">
        <div className={cn("text-[15px] font-bold leading-5 tabular-nums", under && "text-brand-700")}>{formatTime(depart)}</div>
        {other(depart)}
        <div className="text-xs leading-5 tabular-nums text-muted">{formatTime(arrive)}</div>
        {istDateKey(arrive) !== istDateKey(depart) && other(arrive)}
      </div>
      <div className="relative flex justify-center" aria-hidden="true">
        {rail}
        <span className={cn("relative mt-2.5 grid size-5 place-items-center rounded-full bg-surface ring-2 ring-surface", under ? "text-brand-600" : j.status === "COMPLETED" ? "text-success-600" : "text-ink-soft")}>
          <Car className="size-4" />
        </span>
      </div>
      <div className={cn("min-w-0", last ? "pb-1" : "pb-4")}>
        <div className="px-3 py-2.5">
          <Link href={`/travel/${j.id}`} className="break-words font-semibold leading-snug hover:underline">
            {j.origin} → {j.destination}
          </Link>
          <p className="mt-1 text-sm text-muted">{[how, under ? t.staffDay.onWay : j.status === "COMPLETED" ? t.staffDay.done : null].filter(Boolean).join(" · ")}</p>
        </div>
        <Cars journey={j} t={t} />
      </div>
    </li>
  );
}

/**
 * The travel between two programmes: one line (status, travel time, tea break, leave-by); tap to open
 * the rest (free time or overlap, setting the time, and the journey link).
 */
type DayProgramme = DayPlan["programmes"][number];
type Place = NonNullable<DayProgramme["venue"]>;
/** For Google Maps directions: the exact point, else the name. */
const spot = (v: Place) => (v.latitude !== null && v.longitude !== null ? `${v.latitude},${v.longitude}` : [v.name, v.district].filter(Boolean).join(", "));

async function GapRow({ gap, from, to, canManage, t, locale }: { gap: Gap; from: DayProgramme; to: DayProgramme; canManage: boolean; t: Dictionary; locale: Locale }) {
  // Next to a "Busy" programme (private, not theirs) nothing can be planned or changed: they do not know where it is.
  const may = canManage && !from.masked && !to.masked;
  const s = gapStyle[gap.status];
  const d = (m: number) => durationText(m, locale);
  const travel = gap.travelMinutes === null ? t.timeline.travelUnknown : gap.travelMinutes === 0 ? t.timeline.sameVenue : fmt(t.timeline.travel, { time: d(gap.travelMinutes) });
  const leave = gap.leaveBy && gap.travelMinutes !== 0 ? fmt(t.timeline.leaveBy, { time: formatTime(gap.leaveBy) }) : null;
  const link = gap.journeyId
    ? { href: `/travel/${gap.journeyId}`, label: t.timeline.viewJourney }
    : may && gap.travelMinutes !== 0
      ? { href: `/travel/new?from=${from.id}&to=${to.id}`, label: t.timeline.planTravel }
      : null;
  const own = gap.estimate?.source === "own" ? gap.estimate : null;
  const tea = gap.breakMinutes > 0 ? fmt(t.timeline.tea, { time: d(gap.breakMinutes) }) : null;
  const samePlace = from.venueId !== null && from.venueId === to.venueId;
  const road = !gap.journeyId && !samePlace && from.venue && to.venue ? { a: from.venue, b: to.venue } : null;
  const pinned = (v: Place) => v.latitude !== null && v.longitude !== null;
  const google = may && road !== null && pinned(road.a) && pinned(road.b) && (await mapsReady());
  // Ways to fix it, offered only: each opens the normal form with the time filled in.
  const fixes = may && gap.status !== "ok" ? gapFixes(gap, { ...from, start: from.officialStart }, { ...to, start: to.officialStart }) : [];
  const edit = (id: string, s: Date, e: Date) => `/programmes/${id}/edit?start=${encodeURIComponent(toInputDateTime(s))}&end=${encodeURIComponent(toInputDateTime(e))}`;
  return (
    <details className="group mt-1 rounded-xl bg-canvas text-sm">
      <summary className={cn(SUMMARY, "flex min-h-10 items-center gap-2 px-3 py-1.5 pointer-coarse:min-h-[44px]")}>
        <span className={cn("shrink-0", s.cls)} aria-hidden="true">
          {s.icon}
        </span>
        {/* Always one line. Leave-by first: it is what the PA acts on; the icon's colour then says the rest. */}
        <span className="min-w-0 flex-1 truncate">
          <span className={cn("font-semibold", s.cls)}>
            <span className={leave ? "sr-only" : undefined}>{t.timeline[s.label]}</span>
            {leave && <span className="sr-only"> · </span>}
            {leave}
          </span>
          {/* Opened, the lines below say this; on a phone the leave-by time is enough. */}
          <span className={cn("text-ink-soft group-open:hidden", leave && "max-sm:hidden")}>
            {" · "}
            {travel}
            {tea && ` · ${tea}`}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 ease-out group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-ink-soft">
        <span className="inline-flex min-w-0 items-center gap-1">
          <Car className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            {travel}
            {own?.roadKm != null && ` · ${fmt(t.timeline.km, { km: own.roadKm })}`}
            {gap.estimate && ` (${own ? t.timeline.own : t.timeline.estimate})`}
          </span>
        </span>
        {tea && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <Coffee className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {tea}
              {from.breakAfter?.place && ` · ${from.breakAfter.place}`}
            </span>
          </span>
        )}
        <span>{gap.availableMinutes >= 0 ? fmt(t.timeline.free, { time: d(gap.availableMinutes) }) : fmt(t.timeline.overlap, { time: d(-gap.availableMinutes) })}</span>
        {fixes.length > 0 && (
          <div className="w-full pt-1">
            <p className="text-xs font-semibold text-muted">{t.timeline.fixes}</p>
            <ul className="mt-0.5">
              {fixes.map((f) => (
                <li key={f.kind}>
                  {f.kind === "mode" ? (
                    <span className="inline-flex min-h-9 items-center pointer-coarse:min-h-[44px]">{t.timeline.fixMode}</span>
                  ) : (
                    <Link href={edit(f.programmeId, f.start, f.end)} className="inline-flex min-h-9 items-center font-semibold text-brand-700 underline underline-offset-2 pointer-coarse:min-h-[44px]">
                      {f.kind === "move" ? fmt(t.timeline.fixMove, { title: to.title, from: formatTime(f.start), to: formatTime(f.end) }) : fmt(t.timeline.fixShorten, { title: from.title, time: formatTime(f.end) })}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {(may || link) && (
          <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1">
            {may && (
              <GapEditor
                from={{ id: from.id, title: from.title }}
                to={{ id: to.id, title: to.title }}
                road={road && { places: placePair(road.a.id, road.b.id).join(" "), own: own?.own ?? null, estimate: own ? null : (gap.estimate?.minutes ?? null), mapsHref: directionsUrl(spot(road.a), spot(road.b)), google }}
                note={road || samePlace ? null : gap.journeyId ? "journey" : "noPlace"}
                tea={from.breakAfter}
              />
            )}
            {link && (
              <Link href={link.href} className="ml-auto inline-flex min-h-9 items-center font-semibold underline underline-offset-2 pointer-coarse:min-h-[44px]">
                {link.label}
              </Link>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

/** The conflict engine's issues in one line, worded in the chosen language (src/lib/issue-text.ts). */
export async function IssueBar({ issues, className, open }: { issues: Pick<Issue, "kind" | "severity" | "facts">[]; className?: string; /** Where a clash is accepted or refused: all of them in view. */ open?: boolean }) {
  if (issues.length === 0) return null;
  const locale = await getLocale();
  const t = dictionaryFor(locale);
  return (
    <AlertBar
      className={className}
      open={open}
      items={issues.map((i) => ({ critical: i.severity === "critical", ...issueText(i, locale) }))}
      clashes={(n) => (n === 1 ? t.calendar.oneConflict : fmt(t.calendar.conflicts, { count: n }))}
      checks={(n) => (n === 1 ? t.alerts.oneCheck : fmt(t.alerts.checks, { count: n }))}
    />
  );
}

/** Printed sheets: every alert written out, clashes first. */
export async function IssueSheet({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;
  const locale = await getLocale();
  const sorted = [...issues].sort((a, b) => Number(b.severity === "critical") - Number(a.severity === "critical"));
  return (
    <ul className="divide-y divide-line rounded-xl border border-line text-sm">
      {sorted.map((i, k) => {
        const text = issueText(i, locale);
        const critical = i.severity === "critical";
        return (
          <li key={k} className="flex gap-2.5 px-3 py-2">
            {critical ? <OctagonAlert className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-600" aria-hidden="true" />}
            <div className="min-w-0 break-words">
              <p className="font-semibold">{text.title}</p>
              <p className="text-ink-soft">{text.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
