import "server-only";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/authz";
import { segmentPhone } from "@/lib/field-crypto";
import { drivesJourney, journeyAllowed, programmeAllowed, tripEnds, type StaffAccessView } from "@/lib/staff-access";
import { istDateKey, istDayRange, todayKey } from "@/lib/time";
import { listVisibleExecutives } from "@/server/executives";
import { staffLines } from "@/server/finance";
import { fullWhere, journeyWhere, seesJourney } from "@/server/programme-privacy";

/** Whether a staff login sees this (already read) programme whole. */
const staffSeesRow = (user: StaffUser, p: { privacy: string; access: { userId: string | null; driverId: string | null }[] }) =>
  p.privacy === "OPEN" || p.access.some((a) => a.userId === user.id || (a.driverId !== null && a.driverId === user.staff.driverId));

// Everything a staff login (role "staff") reads: its own small queries, so the office pages' data
// (notes, money, bookings, tasks of others, other days) is never loaded for it. Every function
// checks the executive, the schedule range and the trip scope (src/lib/staff-access.ts).

export interface StaffUser extends CurrentUser {
  staff: StaffAccessView;
}
export const isStaffUser = (user: CurrentUser): user is StaffUser => user.staff !== null;

/** Notification kinds a staff login is shown (and counted): its tasks and its own sign-ins. */
export const STAFF_KINDS = [{ kind: { startsWith: "task" } }, { kind: { startsWith: "security." } }];

const PROGRAMME = {
  id: true,
  title: true,
  officialStart: true,
  officialEnd: true,
  expectedEnd: true,
  status: true,
  executive: { select: { name: true } },
  venue: { select: { name: true, address: true, latitude: true, longitude: true } },
} as const;

const DAY = 24 * 3600_000;

/** Programmes from day `from` to day `to` (IST keys) that this login may see, in time order. */
export async function staffProgrammes(user: StaffUser, from: string, to: string) {
  const start = istDayRange(from).start;
  const end = istDayRange(to).end;
  const rows = await prisma.programme.findMany({
    where: {
      executiveId: { in: user.staff.executiveIds },
      status: { not: "DRAFT" },
      officialStart: { lt: end },
      OR: [{ officialStart: { gte: start } }, { officialEnd: { gt: start } }, { expectedEnd: { gt: start } }],
      // A private programme only when they were chosen for it (a staff login is never shown "Busy").
      AND: [fullWhere(user)],
    },
    select: PROGRAMME,
    orderBy: { officialStart: "asc" },
    take: 500,
  });
  const today = todayKey();
  return rows.filter((p) => programmeAllowed(user.staff, today, p));
}
export type StaffProgramme = Awaited<ReturnType<typeof staffProgrammes>>[number];

const TRIP = {
  id: true,
  origin: true,
  destination: true,
  plannedDeparture: true,
  plannedArrival: true,
  actualDeparture: true,
  actualArrival: true,
  status: true,
  executiveId: true,
  executive: { select: { name: true } },
  toProgramme: { select: { ...PROGRAMME, executiveId: true, privacy: true, access: { select: { userId: true, driverId: true } } } },
  segments: {
    orderBy: { position: "asc" },
    select: { id: true, mode: true, fromPlace: true, toPlace: true, departAt: true, arriveAt: true, reference: true, driverId: true, driverName: true, driverPhoneSealed: true, vehicleNumber: true, pickupPoint: true, notes: true },
  },
} as const;

type TripRow = NonNullable<Awaited<ReturnType<typeof tripRow>>>;
const tripRow = (id: string) => prisma.journey.findUnique({ where: { id }, select: TRIP });

/** What a staff login is shown of a trip. Names, vehicles and notes of other people's legs only with "all trips". */
function tripView(user: StaffUser, j: TripRow) {
  const today = todayKey();
  const own = drivesJourney(user.staff, j);
  const to = j.toProgramme;
  const ends = tripEnds(user.staff, j);
  const marks = user.staff.markTrips && j.status !== "CANCELLED";
  return {
    id: j.id,
    origin: j.origin,
    destination: j.destination,
    plannedDeparture: j.plannedDeparture,
    plannedArrival: j.plannedArrival,
    actualDeparture: j.actualDeparture,
    actualArrival: j.actualArrival,
    status: j.status,
    executiveName: j.executive.name,
    /** This person drives it, or a leg of it. */
    own,
    /** What they may mark: Departed as driver of the first leg, Arrived as driver of the last. */
    canMark: { departed: marks && ends.departed, arrived: marks && ends.arrived },
    /** The programme it goes to, only when this login may open it. */
    toProgramme: to && user.staff.executiveIds.includes(to.executiveId) && programmeAllowed(user.staff, today, to) && staffSeesRow(user, to) ? { id: to.id, title: to.title, officialStart: to.officialStart } : null,
    legs: j.segments.map((s) => {
      const mine = s.driverId !== null && s.driverId === user.staff.driverId;
      const open = mine || user.staff.travel === "ALL";
      return {
        id: s.id,
        mine,
        mode: s.mode,
        fromPlace: s.fromPlace,
        toPlace: s.toPlace,
        departAt: s.departAt,
        arriveAt: s.arriveAt,
        reference: s.reference,
        pickupPoint: s.pickupPoint,
        driverName: open && !mine ? s.driverName : null,
        driverPhone: !mine && user.staff.travel === "ALL" && user.staff.seeContacts ? segmentPhone(s) : null,
        vehicleNumber: open ? s.vehicleNumber : null,
        notes: open ? s.notes : null,
      };
    }),
  };
}
export type StaffTrip = ReturnType<typeof tripView>;

/** Trips from day `from` to day `to` that this login may see (its own, or all), in time order. */
export async function staffTrips(user: StaffUser, from: string, to: string): Promise<StaffTrip[]> {
  const { staff } = user;
  if (staff.travel !== "ALL" && !staff.driverId) return [];
  const start = istDayRange(from).start;
  const end = istDayRange(to).end;
  const rows = await prisma.journey.findMany({
    where: {
      executiveId: { in: staff.executiveIds },
      plannedDeparture: { lt: end },
      OR: [
        { plannedDeparture: { gte: start } },
        { plannedArrival: { gt: start } },
        // Left the day before and not arrived yet: the arrival is still to be marked.
        { plannedDeparture: { gte: new Date(start.getTime() - DAY) }, actualDeparture: { not: null }, actualArrival: null, status: { not: "CANCELLED" } },
      ],
      // Their own trips always (they drive them); with "all trips", the others only when both ends are seen whole.
      ...(staff.travel === "ALL" ? { AND: [{ OR: [...(staff.driverId ? [{ segments: { some: { driverId: staff.driverId } } }] : []), journeyWhere(user)] }] } : { segments: { some: { driverId: staff.driverId } } }),
    },
    select: TRIP,
    orderBy: { plannedDeparture: "asc" },
    take: 500,
  });
  const today = todayKey();
  return rows.filter((j) => journeyAllowed(staff, today, j)).map((j) => tripView(user, j));
}

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** One programme, or null when this login may not open it. */
export async function staffProgramme(user: StaffUser, id: string): Promise<StaffProgramme | null> {
  if (!isUuid(id)) return null;
  const p = await prisma.programme.findFirst({ where: { id, executiveId: { in: user.staff.executiveIds }, AND: [fullWhere(user)] }, select: PROGRAMME });
  return p && programmeAllowed(user.staff, todayKey(), p) ? p : null;
}

/** One trip, or null when this login may not open it. */
export async function staffTrip(user: StaffUser, id: string): Promise<StaffTrip | null> {
  if (!isUuid(id)) return null;
  const j = await tripRow(id);
  if (!j || !user.staff.executiveIds.includes(j.executiveId) || !journeyAllowed(user.staff, todayKey(), j)) return null;
  // Not their own trip: only when they see both ends whole.
  if (!drivesJourney(user.staff, j) && !(await seesJourney(user, j.id))) return null;
  return tripView(user, j);
}

/** The day an item is listed under: its own, or the first day shown when it began before that. */
export const listedOn = (at: Date, from: string) => {
  const key = istDateKey(at);
  return key < from ? from : key;
};

/**
 * "My money" (/finance/mine) for any login: only the person's own expenses and own balance line per
 * executive they see. A staff login is its staff row (`d:`), everybody else their account (`u:`);
 * a staff login without a staff row has nothing to show (`null`). Only the fields the page shows.
 */
export async function myMoney(user: CurrentUser) {
  const driverId = user.role === "staff" ? (user.staff?.driverId ?? null) : null;
  if (user.role === "staff" && !driverId) return null;
  const key = driverId ? `d:${driverId}` : `u:${user.id}`;
  const who = driverId ? { spentByDriverId: driverId } : { spentByUserId: user.id };
  const executives = await listVisibleExecutives(user);
  if (executives.length === 0) return { executives, expenses: [], lines: [] };
  const [expenses, lines] = await Promise.all([
    prisma.expense.findMany({
      where: { ...who, executiveId: { in: executives.map((e) => e.id) } },
      select: { id: true, executiveId: true, spentOn: true, description: true, category: true, mode: true, status: true, decisionNote: true, receiptKey: true, amountPaise: true },
      orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
      take: 100,
    }),
    Promise.all(executives.map(async (e) => ({ executive: e, line: (await staffLines(e.id)).find((l) => l.key === key) ?? null }))),
  ]);
  return {
    executives,
    expenses: expenses.map(({ receiptKey, decisionNote, ...e }) => ({ ...e, hasReceipt: receiptKey !== null, decisionNote: e.status === "REJECTED" ? decisionNote : null })),
    lines,
  };
}
