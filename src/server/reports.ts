import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { fullWhere, journeyWhere, type PlanViewer } from "@/server/programme-privacy";
import type { Prisma } from "@/generated/prisma/client";
import { journeyTravelMinutes } from "@/lib/conflicts";
import { groupDurations, summariseProgrammes, summariseTrips, type TripInput } from "@/lib/delay-stats";
import { PROGRAMME_STATUSES, type ProgrammeStatusValue } from "@/lib/labels";
import { addDaysKey, istDayRange, istMonthRange, parseDateKey, todayKey } from "@/lib/time";
import { GLOBAL_ADMIN_ROLE, seesGlobalAdmin } from "@/lib/hidden-admin";
import { masked, type MoneyViewer } from "@/server/finance";

// Everything the report pages and downloads read. Callers have already checked the role
// (requireUser / authorize) and that the executive is visible (resolveExecutive / assertExecutiveVisible).

/** The most rows one download holds, and the most one page of a list holds. */
export const EXPORT_MAX_ROWS = 2000;
export const PAGE_SIZE = 25;
/** The widest range of days the history may cover. */
export const MAX_SPAN_DAYS = 366;
/** The most trips or programmes one month report reads. */
const MONTH_CAP = 5000;

export const MONTH_KEY = /^\d{4}-\d{2}$/;

export function monthKeyShift(year: number, month: number, n: number) {
  const d = new Date(Date.UTC(year, month + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** A month from ?month=, or this month. */
export function readMonth(value: unknown): string {
  return typeof value === "string" && MONTH_KEY.test(value) && +value.slice(5) >= 1 && +value.slice(5) <= 12 ? value : todayKey().slice(0, 7);
}

// ---- Programme history ---------------------------------------------------------------------

export type ProgrammeFilter = { from: string; to: string; statuses: ProgrammeStatusValue[]; q: string; page: number };
export type FilterError = "date" | "range" | "long" | "status" | "text" | "page";

const dayKey = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && parseDateKey(v) !== null);
const filterSchema = z.object({
  from: dayKey,
  to: dayKey,
  status: z.array(z.enum(PROGRAMME_STATUSES)).max(PROGRAMME_STATUSES.length),
  q: z.string().trim().max(100),
  page: z.coerce.number().int().min(1).max(100000),
});

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads ?from=&to=&status=&q=&page= (status may repeat or be separated by commas). Empty dates mean this month. */
export function parseProgrammeFilter(raw: Raw): { ok: true; filter: ProgrammeFilter } | { ok: false; error: FilterError; filter: ProgrammeFilter } {
  const month = istMonthRange(todayKey().slice(0, 7));
  const lastOfMonth = addDaysKey(`${monthKeyShift(month.year, month.month, 1)}-01`, -1);
  const fallback: ProgrammeFilter = { from: `${todayKey().slice(0, 7)}-01`, to: lastOfMonth, statuses: [], q: "", page: 1 };
  const statuses = (Array.isArray(raw.status) ? raw.status : raw.status ? [raw.status] : []).flatMap((s) => s.split(",")).filter(Boolean);
  const parsed = filterSchema.safeParse({
    from: first(raw.from)?.trim() || fallback.from,
    to: first(raw.to)?.trim() || fallback.to,
    status: statuses,
    q: first(raw.q) ?? "",
    page: first(raw.page) || 1,
  });
  if (!parsed.success) {
    const key = String(parsed.error.issues[0]?.path[0]);
    const error: FilterError = key === "status" ? "status" : key === "q" ? "text" : key === "page" ? "page" : "date";
    return { ok: false, error, filter: fallback };
  }
  const f = parsed.data;
  const filter: ProgrammeFilter = { from: f.from, to: f.to, statuses: [...new Set(f.status)], q: f.q, page: f.page };
  if (f.from > f.to) return { ok: false, error: "range", filter: fallback };
  const days = Math.round((parseDateKey(f.to)!.getTime() - parseDateKey(f.from)!.getTime()) / 86_400_000) + 1;
  if (days > MAX_SPAN_DAYS) return { ok: false, error: "long", filter: fallback };
  return { ok: true, filter };
}

function programmeWhere(executiveId: string, f: ProgrammeFilter, viewer: PlanViewer): Prisma.ProgrammeWhereInput {
  return {
    executiveId,
    // A private programme is in a report only for those who see it whole.
    AND: [fullWhere(viewer)],
    officialStart: { gte: istDayRange(f.from).start, lt: istDayRange(f.to).end },
    ...(f.statuses.length ? { status: { in: f.statuses } } : {}),
    ...(f.q
      ? {
          venue: {
            OR: [
              { name: { contains: f.q, mode: "insensitive" } },
              { address: { contains: f.q, mode: "insensitive" } },
              { district: { contains: f.q, mode: "insensitive" } },
            ],
          },
        }
      : {}),
  };
}

export async function countProgrammes(executiveId: string, f: ProgrammeFilter, viewer: PlanViewer) {
  return prisma.programme.count({ where: programmeWhere(executiveId, f, viewer) });
}

/** Programmes of the filter, oldest first, with the venue and the minutes added by "+15" taps. */
export async function findProgrammes(executiveId: string, f: ProgrammeFilter, opts: { skip: number; take: number }, viewer: PlanViewer) {
  const rows = await prisma.programme.findMany({
    where: programmeWhere(executiveId, f, viewer),
    select: {
      id: true,
      title: true,
      officialStart: true,
      officialEnd: true,
      expectedEnd: true,
      status: true,
      venue: { select: { name: true, district: true } },
    },
    orderBy: [{ officialStart: "asc" }, { id: "asc" }],
    skip: opts.skip,
    take: opts.take,
  });
  const sums = rows.length
    ? await prisma.programmeStatusEvent.groupBy({ by: ["programmeId"], where: { programmeId: { in: rows.map((r) => r.id) }, minutes: { gt: 0 } }, _sum: { minutes: true } })
    : [];
  const added = new Map(sums.map((s) => [s.programmeId, s._sum.minutes ?? 0]));
  return rows.map((r) => ({ ...r, minutesAdded: added.get(r.id) ?? 0 }));
}

// ---- Travel and delays ---------------------------------------------------------------------

export async function travelReport(executiveId: string, monthKey: string, viewer: PlanViewer) {
  const month = istMonthRange(monthKey);
  const [journeys, programmes] = await Promise.all([
    prisma.journey.findMany({
      where: { executiveId, plannedDeparture: { gte: month.start, lt: month.end }, status: { not: "CANCELLED" }, ...journeyWhere(viewer) },
      select: {
        plannedDeparture: true,
        plannedArrival: true,
        actualDeparture: true,
        actualArrival: true,
        distanceKm: true,
        segments: { orderBy: { position: "asc" }, select: { mode: true, departAt: true, arriveAt: true, distanceKm: true, driverName: true, driver: { select: { name: true } } } },
      },
      orderBy: { plannedDeparture: "asc" },
      take: MONTH_CAP,
    }),
    prisma.programme.findMany({
      where: { executiveId, officialStart: { gte: month.start, lt: month.end }, status: { notIn: ["DRAFT", "CANCELLED", "POSTPONED"] }, AND: [fullWhere(viewer)] },
      select: { id: true, title: true, officialStart: true, statusEvents: { where: { OR: [{ toStatus: "ONGOING" }, { minutes: { gt: 0 } }] }, select: { toStatus: true, createdAt: true, minutes: true } } },
      orderBy: { officialStart: "asc" },
      take: MONTH_CAP,
    }),
  ]);
  const trips: TripInput[] = journeys.map((j) => ({
    mode: j.segments[0]?.mode ?? "OTHER",
    drivers: j.segments.map((s) => s.driver?.name ?? s.driverName?.trim() ?? "").filter(Boolean),
    km: j.distanceKm ?? j.segments.reduce((s, x) => s + (x.distanceKm ?? 0), 0),
    travelMinutes: journeyTravelMinutes(j),
    plannedDeparture: j.plannedDeparture,
    plannedArrival: j.plannedArrival,
    actualDeparture: j.actualDeparture,
    actualArrival: j.actualArrival,
  }));
  return { trips: summariseTrips(trips), programmes: summariseProgrammes(programmes.map((p) => ({ id: p.id, title: p.title, officialStart: p.officialStart, events: p.statusEvents }))) };
}

// ---- Expenses (approved only) --------------------------------------------------------------

export type ExpenseReport = Awaited<ReturnType<typeof expenseReport>>;

/** `viewer`: for anybody but the Global Administrator their name reads "An admin" (src/lib/hidden-admin.ts). */
export async function expenseReport(executiveId: string, monthKey: string, viewer: MoneyViewer) {
  const month = istMonthRange(monthKey);
  const monthOf = (key: string) => {
    const r = istMonthRange(key);
    return { gte: new Date(Date.UTC(r.year, r.month, 1)), lt: new Date(Date.UTC(r.year, r.month + 1, 1)) };
  };
  const spentOn = monthOf(monthKey);
  const keys = Array.from({ length: 6 }, (_, i) => monthKeyShift(month.year, month.month, i - 5));
  const approved = { executiveId, status: "APPROVED" as const };

  const [categories, people, pending, perMonth] = await Promise.all([
    prisma.expense.groupBy({ by: ["category"], where: { ...approved, spentOn }, _sum: { amountPaise: true }, _count: true }),
    prisma.expense.groupBy({ by: ["spentByUserId", "spentByDriverId"], where: { ...approved, spentOn }, _sum: { amountPaise: true }, _count: true }),
    prisma.expense.count({ where: { executiveId, status: "PENDING", spentOn } }),
    Promise.all(keys.map((key) => prisma.expense.aggregate({ where: { ...approved, spentOn: monthOf(key) }, _sum: { amountPaise: true }, _count: true }))),
  ]);
  const userIds = people.map((p) => p.spentByUserId).filter((x): x is string => !!x);
  const driverIds = people.map((p) => p.spentByDriverId).filter((x): x is string => !!x);
  const [users, drivers] = await Promise.all([
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, role: true } }).then((rows) => rows.map((u) => masked(u, viewer))) : [],
    driverIds.length ? prisma.driver.findMany({ where: { id: { in: driverIds } }, select: { id: true, name: true } }) : [],
  ]);
  const names = new Map<string, string>([...users, ...drivers].map((u) => [u.id, u.name]));
  return {
    month: monthKey,
    totalPaise: categories.reduce((s, c) => s + (c._sum.amountPaise ?? 0), 0),
    count: categories.reduce((s, c) => s + c._count, 0),
    pending,
    byCategory: categories.map((c) => ({ key: c.category as string, paise: c._sum.amountPaise ?? 0, count: c._count })).sort((a, b) => b.paise - a.paise),
    byMonth: keys.map((key, i) => ({ key, paise: perMonth[i]._sum.amountPaise ?? 0, count: perMonth[i]._count })),
    byPerson: people
      .map((p) => ({
        kind: (p.spentByUserId ? "user" : p.spentByDriverId ? "driver" : "office") as "user" | "driver" | "office",
        name: names.get(p.spentByUserId ?? p.spentByDriverId ?? "") ?? "",
        paise: p._sum.amountPaise ?? 0,
        count: p._count,
      }))
      .sort((a, b) => b.paise - a.paise),
  };
}

// ---- Answer times --------------------------------------------------------------------------

const SEP = "\u0001";

/** For everybody but the Global Administrator, answers and decisions they gave are left out. */
export async function answersReport(executiveId: string, monthKey: string, viewerRole: string | null) {
  const month = istMonthRange(monthKey);
  const hide = !seesGlobalAdmin(viewerRole);
  const [answers, requests] = await Promise.all([
    prisma.promptAnswer.findMany({
      where: { executiveId, askedAt: { gte: month.start, lt: month.end }, ...(hide ? { NOT: { user: { is: { role: GLOBAL_ADMIN_ROLE } } } } : {}) },
      select: { kind: true, askedAt: true, answeredAt: true, user: { select: { name: true } }, driver: { select: { name: true } } },
      orderBy: { askedAt: "asc" },
      take: MONTH_CAP * 2,
    }),
    prisma.programmeChangeRequest.findMany({
      where: { programme: { executiveId }, decidedAt: { gte: month.start, lt: month.end }, decidedById: { not: null }, ...(hide ? { NOT: { decidedBy: { is: { role: GLOBAL_ADMIN_ROLE } } } } : {}) },
      select: { createdAt: true, decidedAt: true, decidedBy: { select: { name: true } } },
      orderBy: { decidedAt: "asc" },
      take: MONTH_CAP,
    }),
  ]);
  return {
    answers: groupDurations(answers.map((a) => ({ key: `${a.user?.name ?? a.driver?.name ?? ""}${SEP}${a.kind}`, from: a.askedAt, to: a.answeredAt }))).map((g) => {
      const [person, kind] = g.key.split(SEP);
      return { person, kind, count: g.count, median: g.median, longest: g.longest };
    }),
    approvers: groupDurations(requests.flatMap((r) => (r.decidedAt ? [{ key: r.decidedBy?.name ?? "", from: r.createdAt, to: r.decidedAt }] : []))),
  };
}

// ---- Month summary -------------------------------------------------------------------------

export async function summaryReport(executiveId: string, monthKey: string, viewer: PlanViewer) {
  const month = istMonthRange(monthKey);
  const trendKeys = Array.from({ length: 6 }, (_, i) => monthKeyShift(month.year, month.month, i - 5));
  const trendStart = istMonthRange(trendKeys[0]).start;
  const [byStatus, trendRows, journeys, expenses] = await Promise.all([
    prisma.programme.groupBy({ by: ["status"], where: { executiveId, officialStart: { gte: month.start, lt: month.end }, AND: [fullWhere(viewer)] }, _count: true }),
    prisma.programme.findMany({ where: { executiveId, officialStart: { gte: trendStart, lt: month.end }, status: { notIn: ["CANCELLED"] }, AND: [fullWhere(viewer)] }, select: { officialStart: true }, take: MONTH_CAP * 4 }),
    prisma.journey.findMany({
      where: { executiveId, plannedDeparture: { gte: month.start, lt: month.end }, status: { not: "CANCELLED" }, ...journeyWhere(viewer) },
      select: { plannedDeparture: true, plannedArrival: true, segments: { select: { departAt: true, arriveAt: true, distanceKm: true } } },
      take: MONTH_CAP,
    }),
    prisma.expense.aggregate({
      where: { executiveId, status: "APPROVED", spentOn: { gte: new Date(Date.UTC(month.year, month.month, 1)), lt: new Date(Date.UTC(month.year, month.month + 1, 1)) } },
      _sum: { amountPaise: true },
    }),
  ]);
  return {
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count])) as Partial<Record<ProgrammeStatusValue, number>>,
    trend: trendKeys.map((key) => {
      const r = istMonthRange(key);
      return { key, n: trendRows.filter((p) => p.officialStart >= r.start && p.officialStart < r.end).length };
    }),
    travelMinutes: journeys.reduce((s, j) => s + journeyTravelMinutes(j), 0),
    km: journeys.flatMap((j) => j.segments).reduce((s, x) => s + (x.distanceKm ?? 0), 0),
    expensePaise: expenses._sum.amountPaise ?? 0,
  };
}
