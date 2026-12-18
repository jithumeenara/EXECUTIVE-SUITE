import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ChevronRight, MapPin, OctagonAlert } from "lucide-react";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { canManage, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay } from "@/i18n/dates";
import { addDaysKey, formatTime, istDateKey, istDayRange, istMonthRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { DateJump, QuerySelect } from "@/components/pickers";
import { getDayPlan } from "@/server/day-plan";
import type { Prisma } from "@/generated/prisma/client";
import { fullWhere, pageViewer } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).programmes.list.title };
}

const VIEWS = ["upcoming", "today", "conflicts", "past", "cancelled", "all"] as const;
/** Conflict checks run for days from today up to this many days ahead. */
const CHECK_DAYS = 14;
type View = (typeof VIEWS)[number];

export default async function ProgrammesPage({ searchParams }: PageProps<"/programmes">) {
  const [user, dict, locale] = await Promise.all([requireUser(), getDictionary(), getLocale()]);
  const t = dict.programmes.list;
  const sp = await searchParams;
  const view: View = typeof sp.view === "string" && (VIEWS as readonly string[]).includes(sp.view) ? (sp.view as View) : "upcoming";
  const day = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : "";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  // Excel export of the list's day, or of the month shown (the report route checks the role and the executive again).
  const exportExecutive = canManage(user) ? (await resolveExecutive(user, sp.exec)).executive : null;
  const exportMonth = (day || todayKey()).slice(0, 7);
  const exportFrom = day || `${exportMonth}-01`;
  const exportTo = day || istDateKey(new Date(istMonthRange(exportMonth).end.getTime() - 1));
  const today = istDayRange(todayKey());
  const scope = await executiveFilter(user);
  const viewer = await pageViewer(user);
  // Lead PA and Global Admin can narrow the list to the executives of one PA (a PA sees only theirs anyway).
  const paOptions =
    user.role === "admin" || user.role === "superadmin"
      ? (await prisma.user.findMany({ where: { role: "pa", paAssignments: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } })).map((u) => ({ value: u.id, label: u.name }))
      : [];
  const pa = typeof sp.pa === "string" && paOptions.some((o) => o.value === sp.pa) ? sp.pa : "";
  const paScope: Prisma.ProgrammeWhereInput = pa ? { executive: { pas: { some: { userId: pa } } } } : {};
  const keep = `${q ? `&q=${encodeURIComponent(q)}` : ""}${pa ? `&pa=${encodeURIComponent(pa)}` : ""}`;

  const checkEnd = istDayRange(addDaysKey(todayKey(), CHECK_DAYS)).start;
  const where: Prisma.ProgrammeWhereInput = day ? { ...scope, ...paScope, officialStart: { gte: istDayRange(day).start, lt: istDayRange(day).end } } : {
    ...scope,
    ...paScope,
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { venue: { name: { contains: q, mode: "insensitive" } } }] } : {}),
    ...(view === "upcoming" ? { officialStart: { gte: today.start }, status: { notIn: ["CANCELLED", "POSTPONED"] } } : {}),
    ...(view === "today" ? { officialStart: { gte: today.start, lt: today.end } } : {}),
    ...(view === "past" ? { officialStart: { lt: today.start } } : {}),
    ...(view === "cancelled" ? { status: { in: ["CANCELLED", "POSTPONED"] } } : {}),
    ...(view === "conflicts" ? { officialStart: { gte: today.start, lt: checkEnd }, status: { notIn: ["CANCELLED", "POSTPONED"] } } : {}),
  };
  const programmes = await prisma.programme.findMany({
    // A private programme is listed only for those who see it whole (src/server/programme-privacy.ts).
    where: { AND: [where, fullWhere(viewer)] },
    include: { venue: { select: { name: true } }, executive: { select: { name: true, defaultBufferMinutes: true } } },
    orderBy: { officialStart: view === "past" ? "desc" : "asc" },
    take: 200,
  });
  // Conflict markers for today and the next days (the same checks as the travel planner).
  const flags = new Map<string, "critical" | "warning">();
  const toCheck = new Map<string, { executive: { id: string; defaultBufferMinutes: number }; key: string }>();
  for (const p of programmes) {
    if (p.officialStart < today.start || p.officialStart >= checkEnd) continue;
    const key = istDateKey(p.officialStart);
    toCheck.set(`${p.executiveId}|${key}`, { executive: { id: p.executiveId, defaultBufferMinutes: p.executive.defaultBufferMinutes }, key });
  }
  const plans = await Promise.all([...toCheck.values()].map((c) => getDayPlan(c.executive, c.key, viewer)));
  for (const plan of plans)
    for (const i of plan.analysis.issues) for (const id of i.programmeIds) if (flags.get(id) !== "critical") flags.set(id, i.severity);
  const listed = view === "conflicts" && !day ? programmes.filter((p) => flags.get(p.id) === "critical") : programmes;
  const multiExec = new Set(listed.map((p) => p.executiveId)).size > 1;

  // Group by IST day for easy scanning on a phone.
  const groups = new Map<string, typeof programmes>();
  for (const p of listed) {
    const k = istDateKey(p.officialStart);
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.desc}
        add={canManage(user) && { href: "/programmes/new", label: t.new }}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
      {/* Phones: the search has a line of its own; the date and PA filters share the next. */}
      <form role="search" className="w-full min-w-0 sm:w-auto sm:flex-1">
        <input type="hidden" name="view" value={view} />
        {pa && <input type="hidden" name="pa" value={pa} />}
        <label htmlFor="prog-q" className="sr-only">
          {t.searchLabel}
        </label>
        <input
          id="prog-q"
          name="q"
          defaultValue={q}
          placeholder={t.searchPlaceholder}
          className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3 focus:border-brand-600 focus:outline-none sm:max-w-md"
        />
      </form>
        <DateJump value={day} />
        {paOptions.length > 0 && <QuerySelect param="pa" value={pa} label={t.pa} options={[{ value: "", label: t.allPas }, ...paOptions]} />}
        {exportExecutive && (
          <a href={`/api/reports/programmes?exec=${exportExecutive.id}&from=${exportFrom}&to=${exportTo}&format=xlsx`} className={buttonClass("secondary", "sm")}>
            {t.download}
          </a>
        )}
      </div>
      <Chips items={VIEWS.map((v) => ({ href: `/programmes?view=${v}${keep}`, label: t.view[v], active: !day && v === view }))} />
      {day && (
        <p className="mb-4 text-sm">
          {fmt(t.showing, { day: longDay(istDayRange(day).start, locale) })}{" "}
          <Link href={`/programmes?view=${view}${keep}`} className="font-semibold text-brand-700 hover:underline">
            {t.showAll}
          </Link>
        </p>
      )}

      {listed.length === 0 ? (
        <EmptyState
          title={pa || q ? t.noMatch : t.none}
          description={view === "conflicts" && !day ? fmt(t.noConflicts, { days: CHECK_DAYS }) : view === "upcoming" ? t.noUpcoming : undefined}
          action={canManage(user) && <ButtonLink href="/programmes/new">{t.new}</ButtonLink>}
        />
      ) : (
        <div className="space-y-5">
          {[...groups.entries()].map(([day, items]) => (
            <section key={day} aria-label={longDay(items[0].officialStart, locale)}>
              <h2 className="mb-2 text-sm font-semibold text-muted">{longDay(items[0].officialStart, locale)}</h2>
              <Card>
                <ul className="divide-y divide-line">
                  {items.map((p) => {
                    const st = PROGRAMME_STATUS[p.status];
                    return (
                      <li key={p.id}>
                        <Link href={`/programmes/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-5">
                          <div className="w-14 shrink-0 font-bold tabular-nums">{formatTime(p.officialStart)}</div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 font-semibold leading-snug sm:truncate">{p.title}</p>
                            <p className="flex items-center gap-1 truncate text-sm text-muted">
                              <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                              {p.venue?.name ?? t.noVenue}
                              {multiExec && ` · ${p.executive.name}`}
                            </p>
                          </div>
                          {flags.get(p.id) === "critical" && <OctagonAlert className="size-5 shrink-0 text-brand-600" aria-label={t.conflict} role="img" />}
                          {flags.get(p.id) === "warning" && <AlertTriangle className="size-5 shrink-0 text-warning-600" aria-label={t.warning} role="img" />}
                          <Badge tone={st.tone}>{dict.status[p.status]}</Badge>
                          <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
