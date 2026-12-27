import "server-only";
import { CAR, carNames, carView } from "@/lib/car-words";
import { prisma } from "@/lib/db";
import { shownStatus, onSchedule } from "@/lib/programme-rules";
import { allFundsTotals, activeFunds, fundOverview } from "@/server/funds";
import { samePeriod, type Figures } from "@/lib/fund-sums";
import type { Period } from "@/lib/report-params";
import {
  type AlertRow,
  type AnswerStats,
  type DayLeg,
  type DayPerson,
  type DayPersonLine,
  type DayProgramme,
  type DaySheetData,
  type FundLine,
  type FundReport,
  type FundsReportData,
  type OnTimeReportData,
  type ProgrammeListLine,
  type ProgrammeRow,
  type ProgrammesReportData,
  type ShownStatus,
} from "@/lib/report-data";
import { onTimeOf } from "@/lib/on-time";
import { answerStats, bucketOf, countable, isPrivateAlert, programmeStats, PRIVATE_KIND } from "@/lib/report-stats";
import { istDateKey, istDayRange, toInputDateTime } from "@/lib/time";

// What the Reports page and the Excel download read (REBUILD.md sections 3 and 14). Every query is
// bounded, leaves private programmes out in the database query itself (and again in the pure
// sums), and never selects an encrypted field or a note. Every office login may read
// these; the page and the route check the login before calling.

const hm = (d: Date) => toInputDateTime(d).slice(11, 16);
const NOT_PRIVATE = { kind: { not: PRIVATE_KIND } };
const SCHEDULED = { OR: [{ invitation: null }, { invitation: "accepted" }] };

export const DAY_MAX = 100;
export const PROGRAMMES_COUNTED = 20_000;
export const LIST_MAX = 1_500;
export const WORKS_MAX = 300;
export const ALERTS_MAX = 5_000;

// ---- Day sheet ----

const person = (p: { id: string; name: string; role: string }): DayPerson => ({ id: p.id, name: p.name, role: p.role });

export async function daySheet(day: string, now: Date): Promise<DaySheetData> {
  const { start, end } = istDayRange(day);
  const rows = await prisma.programme.findMany({
    where: { ...NOT_PRIVATE, ...SCHEDULED, startsAt: { lt: end }, endsAt: { gt: start } },
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
    take: DAY_MAX + 1,
    select: {
      id: true,
      kind: true,
      title: true,
      status: true,
      invitation: true,
      startsAt: true,
      reachAt: true,
      endsAt: true,
      place: { select: { name: true } },
      trip: {
        select: {
          ownKm: true,
          ownMinutes: true,
          leaveAt: true,
          departedAt: true,
          arrivedAt: true,
          driver: { select: { id: true, name: true, role: true } },
          carChoice: CAR.carChoice,
          rideLeg: CAR.rideLeg,
          vehicle: { select: { name: true, number: true } },
          people: { select: { person: { select: { id: true, name: true, role: true } } } },
          legs: {
            orderBy: { position: "asc" },
            take: 20,
            // Only what the sheet shows: no encrypted field of a leg.
            select: { mode: true, fromText: true, toText: true, departsAt: true, arrivesAt: true, carrier: true, pickupName: true, pickupPerson: { select: { name: true } } },
          },
        },
      },
    },
  });
  const truncated = rows.length > DAY_MAX;
  const programmes: DayProgramme[] = rows
    .slice(0, DAY_MAX)
    .filter((r) => r.kind !== PRIVATE_KIND && onSchedule(r))
    .map((r) => {
      const t = r.trip;
      return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        start: hm(r.startsAt),
        reach: r.reachAt ? hm(r.reachAt) : null,
        place: r.place?.name ?? null,
        status: shownStatus(r, now) as ShownStatus,
        stored: r.status,
        trip: t
          ? {
              driver: t.driver ? person(t.driver) : null,
              // The car there after a flight or train, or one that is not ours: with its driver, who is not of the office.
              vehicle: t.vehicle ? (t.vehicle.number ? `${t.vehicle.name} (${t.vehicle.number})` : t.vehicle.name) : (carNames({ ...carView(t, r.id), ...(t.driver ? { driver: null } : {}) }) ?? null),
              along: t.people.map((x) => person(x.person)),
              leaveAt: t.leaveAt ? hm(t.leaveAt) : null,
              km: t.ownKm,
              minutes: t.ownMinutes,
              left: t.departedAt ? hm(t.departedAt) : null,
              arrived: t.arrivedAt ? hm(t.arrivedAt) : null,
              legs: t.legs.map(
                (l): DayLeg => ({
                  mode: l.mode,
                  from: l.fromText,
                  to: l.toText,
                  departs: { day: istDateKey(l.departsAt), time: hm(l.departsAt) },
                  arrives: { day: istDateKey(l.arrivesAt), time: hm(l.arrivesAt) },
                  carrier: l.carrier,
                  pickup: l.pickupPerson?.name ?? l.pickupName,
                }),
              ),
            }
          : null,
      };
    });

  const people = new Map<string, DayPersonLine>();
  const add = (p: DayPerson, as: "driver" | "along") => {
    const line = people.get(p.id) ?? { ...p, as: [] };
    if (!line.as.includes(as)) line.as.push(as);
    people.set(p.id, line);
  };
  for (const p of programmes) {
    if (p.trip?.driver) add(p.trip.driver, "driver");
    for (const a of p.trip?.along ?? []) add(a, "along");
  }
  return { day, programmes, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)), truncated };
}

// ---- Programmes ----

export async function programmesReport(period: Pick<Period, "from" | "to">, now: Date): Promise<ProgrammesReportData> {
  const rows = await prisma.programme.findMany({
    where: { ...NOT_PRIVATE, ...SCHEDULED, startsAt: { gte: istDayRange(period.from).start, lt: istDayRange(period.to).end } },
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
    take: PROGRAMMES_COUNTED + 1,
    select: { id: true, kind: true, title: true, status: true, invitation: true, startsAt: true, reachAt: true, endsAt: true, placeId: true, place: { select: { name: true } } },
  });
  const capped = rows.length > PROGRAMMES_COUNTED;
  const kept: ProgrammeRow[] = rows.slice(0, PROGRAMMES_COUNTED).map((r) => ({ id: r.id, kind: r.kind, title: r.title, status: r.status, invitation: r.invitation, startsAt: r.startsAt, reachAt: r.reachAt, endsAt: r.endsAt, placeId: r.placeId, placeName: r.place?.name ?? null }));
  const counted = kept.filter(countable);
  const list: ProgrammeListLine[] = counted.slice(0, LIST_MAX).map((p) => ({
    day: istDateKey(p.startsAt),
    start: hm(p.startsAt),
    reach: p.reachAt ? hm(p.reachAt) : null,
    title: p.title,
    kind: p.kind,
    place: p.placeName,
    bucket: bucketOf(p, now),
  }));
  return { stats: programmeStats(kept, now), list, notListed: Math.max(0, counted.length - list.length), capped };
}

// ---- On time: at how many places, at how many not ----

/** Programmes they went to: marked attended, or with a time of arrival; private ones are never counted. */
export async function arrivals(period: Pick<Period, "from" | "to">, now: Date) {
  const end = istDayRange(period.to).end;
  const rows = await prisma.programme.findMany({
    where: { ...NOT_PRIVATE, startsAt: { gte: istDayRange(period.from).start, lt: end < now ? end : now }, AND: [SCHEDULED, { OR: [{ status: "attended" }, { status: "planned", trip: { arrivedAt: { not: null } } }] }] },
    orderBy: { startsAt: "desc" },
    take: PROGRAMMES_COUNTED,
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, place: { select: { name: true } }, trip: { select: { arrivedAt: true } } },
  });
  return onTimeOf(rows.map((r) => ({ id: r.id, title: r.title, kind: r.kind, place: r.place?.name ?? null, startsAt: r.startsAt, reachAt: r.reachAt, arrivedAt: r.trip?.arrivedAt ?? null })));
}

export async function onTimeReport(period: Pick<Period, "from" | "to">, now: Date): Promise<OnTimeReportData> {
  const { rows, ...counts } = await arrivals(period, now);
  return {
    ...counts,
    list: rows.slice(0, LIST_MAX).map((r) => ({ day: istDateKey(r.due), due: hm(r.due), arrived: r.arrivedAt ? hm(r.arrivedAt) : null, title: r.title, place: r.place, late: r.late, state: r.state })),
    notListed: Math.max(0, rows.length - LIST_MAX),
  };
}

// ---- Funds (the same sums as the fund page and the profile; nothing is added up here) ----

const line = (f: Pick<Figures, "limit" | "used" | "spent" | "needed" | "balance">): FundLine => ({ limit: f.limit, used: f.used, spent: f.spent, needed: f.needed, balance: f.balance });

export async function fundsReport(period: Period, term: { from: string; to: string }, today: string): Promise<FundsReportData> {
  const funds = await activeFunds();
  const views = (await Promise.all(funds.map((f) => fundOverview(f.id, term, today, period.fy)))).filter((v) => v !== null);
  const wholeTerm = period.kind === "term";
  const out: FundReport[] = views.map((v) => {
    const names = new Map(v.categories.map((c) => [c.id, c.name]));
    // The works of the year asked for, or of the whole term.
    const inPeriod = v.works.filter((w) => wholeTerm || samePeriod(v.span, w.fy, v.fy));
    return {
      id: v.id,
      name: v.name,
      covers: wholeTerm || v.span.years === 1 ? null : v.span.label,
      figures: line(wholeTerm ? v.term : v.year),
      categories: v.categories.map((c) => ({ name: c.name, works: c.count, ...line(c.figures) })),
      works: inPeriod.slice(0, WORKS_MAX).map((w) => ({
        name: w.name,
        category: names.get(w.categoryId) ?? "",
        place: w.place,
        sanctioned: w.sanctioned,
        spent: w.spent,
        stage: w.stage,
        state: w.closed ? ("closed" as const) : w.hold?.state === "ask" ? ("held" as const) : ("running" as const),
      })),
      notListed: Math.max(0, inPeriod.length - WORKS_MAX),
    };
  });
  let all: FundLine | null = null;
  if (out.length > 1) {
    const totals = await allFundsTotals(term, today, period.fy);
    all = line(wholeTerm ? totals.term : totals.year);
  }
  return { fy: period.fy, funds: out, all };
}

// ---- Telegram answer times ----

export async function answersReport(period: Pick<Period, "from" | "to">): Promise<AnswerStats> {
  const rows = await prisma.alert.findMany({
    where: { sendFrom: { gte: istDayRange(period.from).start, lt: istDayRange(period.to).end } },
    orderBy: { sendFrom: "asc" },
    take: ALERTS_MAX,
    select: { kind: true, programmeId: true, todoId: true, state: true, answeredAt: true, answeredVia: true, deliveries: { select: { sentAt: true, problem: true } } },
  });
  // Private programmes (and promises written on one) are never counted.
  const todoIds = [...new Set(rows.flatMap((r) => (r.todoId ? [r.todoId] : [])))];
  const todos = todoIds.length ? await prisma.todo.findMany({ where: { id: { in: todoIds }, programmeId: { not: null } }, select: { id: true, programmeId: true } }) : [];
  const todoProgramme = new Map(todos.map((t) => [t.id, t.programmeId]));
  const programmeIds = [...new Set([...rows.flatMap((r) => (r.programmeId ? [r.programmeId] : [])), ...todos.flatMap((t) => (t.programmeId ? [t.programmeId] : []))])];
  // One that is gone may have been private, so it counts as private too.
  const open = programmeIds.length ? await prisma.programme.findMany({ where: { id: { in: programmeIds }, ...NOT_PRIVATE }, select: { id: true } }) : [];
  const openIds = new Set(open.map((o) => o.id));
  const privateIds = new Set(programmeIds.filter((id) => !openIds.has(id)));

  let notReached = 0;
  const alerts: AlertRow[] = [];
  for (const r of rows) {
    if (isPrivateAlert(r, privateIds, todoProgramme)) continue;
    notReached += r.deliveries.filter((d) => d.problem !== null).length;
    const sent = r.deliveries.flatMap((d) => (d.sentAt ? [d.sentAt.getTime()] : []));
    alerts.push({ kind: r.kind, sentAt: sent.length ? new Date(Math.min(...sent)) : null, answeredAt: r.answeredAt, answeredVia: r.answeredVia, state: r.state, programmeId: r.programmeId, todoId: r.todoId });
  }
  return answerStats(alerts, notReached);
}
