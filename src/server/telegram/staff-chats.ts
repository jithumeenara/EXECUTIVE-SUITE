import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { AuthorizationError } from "@/lib/authz-error";
import { ROLES, type Role } from "@/lib/permissions";
import { journeyAllowed, tripEnds } from "@/lib/staff-access";
import { TRIP_REFUSED, tripKeyboard, tripText, type DayData, type Off, type StaffReach, type TripCard } from "@/lib/staff-message";
import type { TripEnd } from "@/lib/telegram-format";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { istDateKey, istDayRange, parseDateKey } from "@/lib/time";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { TripRefusal, markTrip } from "@/server/trip-marks";
import { telegramRole } from "./links";

// The chats of staff (DriverTelegramLink): who they belong to, what they may be shown, and the taps
// on a trip's message. Read from the database every time, so a blocked login, a person who left or a
// trip given to another driver takes effect at once.

export interface StaffChat extends StaffReach {
  linkId: string;
  chatId: string;
  linkedAt: Date;
  name: string;
  /** Their login, if they have one: the actor in the audit log. */
  userId: string | null;
  mayMark: boolean;
}

const LINK = {
  id: true,
  chatId: true,
  linkedAt: true,
  driver: {
    select: {
      id: true,
      name: true,
      user: {
        select: {
          id: true,
          role: true,
          banned: true,
          deletedAt: true,
          twoFactorEnabled: true,
          paAssignments: { select: { executiveId: true } },
          staffAccess: { select: { range: true, travel: true, markTrips: true, markProgrammes: true, seeContacts: true, executives: { select: { executiveId: true } } } },
        },
      },
    },
  },
} as const satisfies Prisma.DriverTelegramLinkSelect;

/** Linked chats of staff who work here and whose login, if any, is not blocked. */
export async function staffChats(where: Prisma.DriverTelegramLinkWhereInput = {}): Promise<StaffChat[]> {
  const [links, policy] = await Promise.all([prisma.driverTelegramLink.findMany({ where: { AND: [where, { driver: { active: true } }] }, select: LINK }), getTwoFactorPolicy()]);
  return links.flatMap(({ driver, ...link }): StaffChat[] => {
    const base = { linkId: link.id, chatId: link.chatId, linkedAt: link.linkedAt, driverId: driver.id, name: driver.name };
    const u = driver.user;
    if (!u || u.deletedAt) return [{ ...base, userId: null, staff: null, executiveIds: null, mayMark: true }];
    const role = (ROLES as readonly string[]).includes(u.role ?? "") ? (u.role as Role) : null;
    if (!role || u.banned) return [];
    if (role !== "staff") {
      // Works as a PA: the rules of any PA's Telegram, and the executives they are assigned to.
      if (!telegramRole(u, policy)) return [];
      return [{ ...base, userId: u.id, staff: null, executiveIds: role === "pa" ? u.paAssignments.map((a) => a.executiveId) : null, mayMark: true }];
    }
    const a = u.staffAccess;
    // As on the web: a login that still has to set up two-step sign-in opens nothing.
    if (!a || (!u.twoFactorEnabled && isTwoFactorRequired(policy, role))) return [];
    const executiveIds = a.executives.map((e) => e.executiveId);
    return [{ ...base, userId: u.id, executiveIds, mayMark: a.markTrips, staff: { driverId: driver.id, range: a.range, travel: a.travel, markTrips: a.markTrips, markProgrammes: a.markProgrammes, seeContacts: a.seeContacts, executiveIds } }];
  });
}

const offOf = (status: string): Off => (status === "CANCELLED" ? "cancelled" : status === "POSTPONED" ? "postponed" : null);

/** One IST day for these staff: the executives they go with or drive, programmes (no drafts) and trips. */
export async function loadDay(date: string, driverIds: string[]): Promise<DayData> {
  const { start, end } = istDayRange(date);
  const active = { executive: { active: true } };
  const people = await prisma.dayPerson.findMany({ where: { date: parseDateKey(date)!, driverId: { in: driverIds }, ...active }, select: { executiveId: true, driverId: true, startsAt: true, endsAt: true } });
  const executiveIds = [...new Set(people.map((p) => p.executiveId))];
  const [programmes, segments, bare] = await Promise.all([
    prisma.programme.findMany({
      where: { executiveId: { in: executiveIds }, status: { not: "DRAFT" }, officialStart: { gte: start, lt: end } },
      select: { id: true, executiveId: true, title: true, officialStart: true, officialEnd: true, status: true, venue: { select: { name: true } } },
    }),
    prisma.journeySegment.findMany({
      where: { departAt: { gte: start, lt: end }, OR: [{ journey: { ...active, executiveId: { in: executiveIds } } }, { driverId: { in: driverIds }, journey: active }] },
      select: { id: true, mode: true, fromPlace: true, toPlace: true, departAt: true, arriveAt: true, reference: true, driverId: true, driverName: true, vehicleNumber: true, pickupPoint: true, journey: { select: { executiveId: true, status: true } } },
    }),
    // A trip with no legs yet: only from where to where, and when.
    prisma.journey.findMany({
      where: { executiveId: { in: executiveIds }, plannedDeparture: { gte: start, lt: end }, segments: { none: {} } },
      select: { id: true, executiveId: true, origin: true, destination: true, plannedDeparture: true, plannedArrival: true, status: true },
    }),
  ]);
  const ids = [...new Set([...executiveIds, ...segments.map((s) => s.journey.executiveId)])];
  const executives = await prisma.executive.findMany({ where: { id: { in: ids } }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true } });
  return {
    executives,
    people: people.map((p) => ({ executiveId: p.executiveId, driverId: p.driverId!, from: p.startsAt, until: p.endsAt })),
    // The official times: running over for a few minutes is not a new plan.
    programmes: programmes.map((p) => ({ id: p.id, executiveId: p.executiveId, start: p.officialStart, end: p.officialEnd, title: p.title, venue: p.venue?.name ?? null, off: offOf(p.status) })),
    legs: [
      ...segments.map((s) => ({
        id: s.id,
        executiveId: s.journey.executiveId,
        driverId: s.driverId,
        start: s.departAt,
        end: s.arriveAt,
        mode: s.mode,
        from: s.fromPlace,
        to: s.toPlace,
        reference: s.reference,
        driver: s.driverName,
        vehicle: s.vehicleNumber,
        pickup: s.pickupPoint,
        off: offOf(s.journey.status),
      })),
      ...bare.map((j) => ({ id: j.id, executiveId: j.executiveId, driverId: null, start: j.plannedDeparture, end: j.plannedArrival, mode: "ROAD_OWN_CAR", from: j.origin, to: j.destination, reference: null, driver: null, vehicle: null, pickup: null, off: offOf(j.status) })),
    ],
  };
}

export const TRIP = {
  id: true,
  executiveId: true,
  plannedDeparture: true,
  plannedArrival: true,
  actualDeparture: true,
  actualArrival: true,
  status: true,
  executive: { select: { name: true, active: true } },
  segments: { orderBy: { position: "asc" }, select: { driverId: true, mode: true, fromPlace: true, toPlace: true, departAt: true, arriveAt: true, vehicleNumber: true, pickupPoint: true } },
} as const satisfies Prisma.JourneySelect;
export type TripRow = Prisma.JourneyGetPayload<{ select: typeof TRIP }>;

type Allowed = Parameters<typeof journeyAllowed>[2] & { executiveId: string };

/** The trip is theirs to see: they drive it, and their login (if any) covers the executive and the day. */
export const drives = (who: StaffChat, j: Allowed, now: Date) =>
  j.segments.some((s) => s.driverId === who.driverId) && (who.executiveIds === null || who.executiveIds.includes(j.executiveId)) && journeyAllowed(who.staff, istDateKey(now), j);

/** The trip as its driver's message shows it. */
export function tripCard(who: StaffChat, j: TripRow): TripCard {
  const ends = tripEnds(who, j);
  return {
    id: j.id,
    executive: j.executive.name,
    plannedDeparture: j.plannedDeparture,
    actualDeparture: j.actualDeparture,
    actualArrival: j.actualArrival,
    cancelled: j.status === "CANCELLED",
    legs: j.segments.filter((s) => s.driverId === who.driverId).map((s) => ({ start: s.departAt, end: s.arriveAt, mode: s.mode, from: s.fromPlace, to: s.toPlace, vehicle: s.vehicleNumber, pickup: s.pickupPoint })),
    may: { departed: who.mayMark && ends.departed, arrived: who.mayMark && ends.arrived },
  };
}

type Tapped = { note: string; alert: boolean; message: { text: string; keyboard: ReturnType<typeof tripKeyboard> } | null };

/** "Arrived" comes up where "Departed" was: a second tap this soon is not an arrival. */
const ARRIVE_AFTER_MS = 2 * 60_000;

/** "Departed" / "Arrived" tapped in a driver's chat. Every check is made again; the first tap counts. */
export async function tapTrip(driverId: string, end: TripEnd, journeyId: string): Promise<Tapped> {
  const [who] = await staffChats({ driverId });
  if (!who) return { note: TRIP_REFUSED["not-yours"], alert: true, message: null };
  let note = "സേവ് ചെയ്തു · Saved";
  let alert = false;
  try {
    const r = await markTrip({
      id: journeyId,
      kind: end,
      at: null,
      actorId: who.userId,
      via: `${who.name}, Telegram`,
      allowed: (j) => {
        if (!who.mayMark || !drives(who, j, new Date()) || !tripEnds(who, j)[end]) throw new TripRefusal("not-yours", "You can mark only your own trips.");
        if (end === "arrived" && j.actualDeparture && Date.now() - j.actualDeparture.getTime() < ARRIVE_AFTER_MS) throw new TripRefusal("order", "Arrival must be after the departure.");
      },
    });
    if ("already" in r) note = "നേരത്തേ രേഖപ്പെടുത്തി · Already recorded";
  } catch (err) {
    if (!(err instanceof TripRefusal)) {
      console.error("Telegram trip button failed:", err instanceof Error ? err.message : err);
      return { note: err instanceof AuthorizationError ? err.message : "സേവ് ആയില്ല. വീണ്ടും അമർത്തുക. · Not saved. Tap again.", alert: true, message: null };
    }
    note = TRIP_REFUSED[err.code];
    alert = true;
  }
  // The message shows how the trip stands now, also after a refusal (cancelled, already marked).
  const j = await prisma.journey.findUnique({ where: { id: journeyId }, select: TRIP });
  if (!j || !drives(who, j, new Date())) return { note, alert, message: null };
  const card = tripCard(who, j);
  return { note, alert, message: { text: tripText(card), keyboard: tripKeyboard(card) } };
}
