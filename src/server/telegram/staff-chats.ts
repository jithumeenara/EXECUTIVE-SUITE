import "server-only";
import { say, staffLang, type TgLang } from "@/lib/tg-lang";
import { prisma } from "@/lib/db";
import { STAFF_ACCESS, staffRowsSeeing, staffRowsSeeingTrip } from "@/server/programme-privacy";
import type { Prisma } from "@/generated/prisma/client";
import { AuthorizationError } from "@/lib/authz-error";
import { ROLES, type Role } from "@/lib/permissions";
import { effectiveEnd } from "@/lib/conflicts";
import { journeyAllowed, loginOver, programmeAllowed, tripEnds } from "@/lib/staff-access";
import { OVER_AFTER_ANSWER_MS, overTooSoon, tripRefused, overKeyboard, overOpen, overText, staffAtEnd, tripKeyboard, tripText, type DayData, type Off, type OverCard, type StaffReach, type TripCard, type TripKeyboard } from "@/lib/staff-message";
import type { TripEnd } from "@/lib/telegram-format";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { istDateKey, istDayRange, parseDateKey } from "@/lib/time";
import { driversOfDay, type DayDriver } from "@/server/day-drivers";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { extendProgrammeBy, recordProgrammeHeld, setProgrammeStatus, type Actor } from "@/server/programme-status";
import { TripRefusal, markTrip } from "@/server/trip-marks";
import { telegramRole } from "./links";
import { executiveLabel } from "@/lib/executive-label";

// The chats of staff (DriverTelegramLink, or the account's own TelegramLink for somebody who works as
// a PA or Admin: then one chat has both): who they belong to, what they may be shown, and the taps
// on a trip's message. Read from the database every time, so a blocked login, a person who left or a
// trip given to another driver takes effect at once.

export interface StaffChat extends StaffReach {
  linkId: string;
  chatId: string;
  linkedAt: Date;
  name: string;
  /** Their login, if they have one: the actor in the audit log. */
  userId: string | null;
  /** The chat is their account's (PA or Admin), which also has the office's commands and questions. */
  office: "pa" | "admin" | null;
  mayMark: boolean;
  /** The language of their messages (src/lib/tg-lang.ts). */
  lang: TgLang;
}

const PERSON = {
  id: true,
  name: true,
  telegramLanguage: true,
  user: {
    select: {
      id: true,
      locale: true,
      telegramLanguage: true,
      role: true,
      banned: true,
      deletedAt: true,
      twoFactorEnabled: true,
      paAssignments: { select: { executiveId: true } },
      staffAccess: { select: { range: true, travel: true, markTrips: true, markProgrammes: true, seeContacts: true, validUntil: true, executives: { select: { executiveId: true } } } },
    },
  },
} as const satisfies Prisma.DriverSelect;
const CHAT = { id: true, chatId: true, linkedAt: true } as const;

/** Linked chats of staff who work here and whose login, if any, is not blocked: one for each person. */
export async function staffChats(driverId?: string): Promise<StaffChat[]> {
  const works = { active: true, ...(driverId ? { id: driverId } : {}) };
  const [own, accounts, policy] = await Promise.all([
    prisma.driverTelegramLink.findMany({ where: { driver: works }, select: { ...CHAT, driver: { select: PERSON } } }),
    prisma.telegramLink.findMany({ where: { user: { role: { in: ["pa", "admin"] }, staffMember: works } }, select: { ...CHAT, user: { select: { staffMember: { select: PERSON } } } } }),
    getTwoFactorPolicy(),
  ]);
  const links = [...own.map((l) => ({ ...l, account: false })), ...accounts.map(({ user, ...l }) => ({ ...l, driver: user.staffMember!, account: true }))];
  // Linked twice (two phones): the newest chat is the one they use.
  const newest = new Map(links.sort((a, b) => a.linkedAt.getTime() - b.linkedAt.getTime()).map((l) => [l.driver.id, l]));
  return [...newest.values()].flatMap(({ driver, account, ...link }): StaffChat[] => {
    const u = driver.user;
    const office: StaffChat["office"] = !account ? null : u?.role === "admin" ? "admin" : "pa";
    const lang = staffLang(driver, u && !u.deletedAt ? u : null);
    const base = { linkId: link.id, chatId: link.chatId, linkedAt: link.linkedAt, driverId: driver.id, name: driver.name, office, lang };
    if (!u || u.deletedAt) return [{ ...base, userId: null, staff: null, executiveIds: null, mayMark: true }];
    const role = (ROLES as readonly string[]).includes(u.role ?? "") ? (u.role as Role) : null;
    if (!role || u.banned) return [];
    if (role !== "staff") {
      // Works as a PA: the rules of any PA's Telegram, and the executives they are assigned to.
      if (!telegramRole(u, policy)) return [];
      return [{ ...base, userId: u.id, staff: null, executiveIds: role === "pa" ? u.paAssignments.map((a) => a.executiveId) : null, mayMark: true }];
    }
    const a = u.staffAccess;
    // As on the web: a login that has ended, or still has to set up two-step sign-in, opens nothing.
    if (!a || loginOver(a.validUntil, new Date()) || (!u.twoFactorEnabled && isTwoFactorRequired(policy, role))) return [];
    const executiveIds = a.executives.map((e) => e.executiveId);
    return [{ ...base, userId: u.id, executiveIds, mayMark: a.markTrips, staff: { driverId: driver.id, range: a.range, until: a.validUntil ? istDateKey(a.validUntil) : null, travel: a.travel, markTrips: a.markTrips, markProgrammes: a.markProgrammes, seeContacts: a.seeContacts, executiveIds } }];
  });
}

const offOf = (status: string): Off => (status === "CANCELLED" ? "cancelled" : status === "POSTPONED" ? "postponed" : null);

type OnDay = { executiveId: string; driverId: string | null; startsAt: Date | null; endsAt: Date | null };

/** The driver of the day is with the executive all day, also when put on the day for a part of it. Not one who does not drive any more. */
export function withDayDrivers<T extends OnDay>(people: T[], drivers: Pick<DayDriver, "executiveId" | "driver" | "gone">[]): OnDay[] {
  const all = drivers.flatMap((d) => (d.driver && !d.gone ? [{ executiveId: d.executiveId, driverId: d.driver.id, startsAt: null, endsAt: null }] : []));
  return [...people.filter((p) => !all.some((d) => d.executiveId === p.executiveId && d.driverId === p.driverId)), ...all];
}

/** Both ends of a trip, with who may see them (private programmes). */
const TRIP_ENDS = { fromProgramme: { select: STAFF_ACCESS }, toProgramme: { select: STAFF_ACCESS } } as const;

/** One IST day for these staff: the executives they go with or drive, programmes (no drafts) and trips. */
export async function loadDay(date: string, driverIds: string[]): Promise<DayData> {
  const { start, end } = istDayRange(date);
  const active = { executive: { active: true } };
  const [added, drivers, working] = await Promise.all([
    prisma.dayPerson.findMany({ where: { date: parseDateKey(date)!, driverId: { in: driverIds }, ...active }, select: { executiveId: true, driverId: true, startsAt: true, endsAt: true } }),
    driversOfDay(date),
    prisma.executive.findMany({ where: { active: true }, select: { id: true } }),
  ]);
  const people = withDayDrivers(added, [...drivers.values()].filter((d) => d.driver && driverIds.includes(d.driver.id) && working.some((e) => e.id === d.executiveId)));
  const executiveIds = [...new Set(people.map((p) => p.executiveId))];
  const [programmes, segments, bare] = await Promise.all([
    prisma.programme.findMany({
      where: { executiveId: { in: executiveIds }, status: { not: "DRAFT" }, officialStart: { gte: start, lt: end } },
      select: { id: true, executiveId: true, title: true, officialStart: true, officialEnd: true, status: true, venue: { select: { name: true } }, ...STAFF_ACCESS },
    }),
    prisma.journeySegment.findMany({
      where: { departAt: { gte: start, lt: end }, OR: [{ journey: { ...active, executiveId: { in: executiveIds } } }, { driverId: { in: driverIds }, journey: active }] },
      select: { id: true, mode: true, fromPlace: true, toPlace: true, departAt: true, arriveAt: true, reference: true, driverId: true, driverName: true, vehicleNumber: true, pickupPoint: true, journey: { select: { executiveId: true, status: true, ...TRIP_ENDS } } },
    }),
    // A trip with no legs yet: only from where to where, and when.
    prisma.journey.findMany({
      where: { executiveId: { in: executiveIds }, plannedDeparture: { gte: start, lt: end }, segments: { none: {} } },
      select: { id: true, executiveId: true, origin: true, destination: true, plannedDeparture: true, plannedArrival: true, status: true, ...TRIP_ENDS },
    }),
  ]);
  const ids = [...new Set([...executiveIds, ...segments.map((s) => s.journey.executiveId)])];
  const executives = await prisma.executive.findMany({ where: { id: { in: ids } }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, designation: true } });
  return {
    executives,
    people: people.map((p) => ({ executiveId: p.executiveId, driverId: p.driverId!, from: p.startsAt, until: p.endsAt })),
    // The official times: running over for a few minutes is not a new plan.
    programmes: programmes.map((p) => ({ id: p.id, executiveId: p.executiveId, start: p.officialStart, end: p.officialEnd, title: p.title, venue: p.venue?.name ?? null, off: offOf(p.status), seenBy: staffRowsSeeing(p) })),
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
        seenBy: staffRowsSeeingTrip(s.journey),
      })),
      ...bare.map((j) => ({ id: j.id, executiveId: j.executiveId, driverId: null, start: j.plannedDeparture, end: j.plannedArrival, mode: "ROAD_OWN_CAR", from: j.origin, to: j.destination, reference: null, driver: null, vehicle: null, pickup: null, off: offOf(j.status), seenBy: staffRowsSeeingTrip(j) })),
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
  executive: { select: { name: true, designation: true, active: true } },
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
    executive: executiveLabel(j.executive),
    plannedDeparture: j.plannedDeparture,
    actualDeparture: j.actualDeparture,
    actualArrival: j.actualArrival,
    cancelled: j.status === "CANCELLED",
    legs: j.segments.filter((s) => s.driverId === who.driverId).map((s) => ({ start: s.departAt, end: s.arriveAt, mode: s.mode, from: s.fromPlace, to: s.toPlace, vehicle: s.vehicleNumber, pickup: s.pickupPoint })),
    may: { departed: who.mayMark && ends.departed, arrived: who.mayMark && ends.arrived },
  };
}

type Tapped = { note: string; alert: boolean; message: { text: string; keyboard: TripKeyboard } | null; saved?: boolean };

const PROGRAMME = {
  id: true,
  executiveId: true,
  title: true,
  officialStart: true,
  officialEnd: true,
  expectedEnd: true,
  status: true,
  venue: { select: { name: true } },
  executive: { select: { name: true, designation: true, active: true } },
} as const satisfies Prisma.ProgrammeSelect;
export type ProgrammeRow = Prisma.ProgrammeGetPayload<{ select: typeof PROGRAMME }>;
type Marked = Pick<ProgrammeRow, "id" | "executiveId" | "officialStart" | "officialEnd" | "expectedEnd" | "status">;

/** On the schedule and not marked as over. */
const OPEN = ["PLANNED", "CONFIRMED", "EN_ROUTE", "ONGOING"] as const;
const isOpen = (status: string) => (OPEN as readonly string[]).includes(status);

/** Programmes that have started and may be about to end. */
export const programmesOn = (now: Date) =>
  prisma.programme.findMany({ where: { status: { in: [...OPEN] }, executive: { active: true }, officialStart: { lte: now, gt: new Date(now.getTime() - 48 * 3600_000) } }, orderBy: { officialStart: "asc" }, select: PROGRAMME });

/** Staff ids that are with the executive when this programme ends (rule: staffAtEnd). */
export async function staffThere(p: Pick<Marked, "id" | "executiveId" | "officialStart" | "officialEnd">): Promise<Set<string>> {
  const date = istDateKey(p.officialStart);
  const { start, end } = istDayRange(date);
  const [added, trips, next, drivers, privacy] = await Promise.all([
    prisma.dayPerson.findMany({ where: { executiveId: p.executiveId, date: parseDateKey(date)!, driverId: { not: null } }, select: { driverId: true, startsAt: true, endsAt: true } }),
    prisma.journey.findMany({
      where: { executiveId: p.executiveId, status: { not: "CANCELLED" }, OR: [{ toProgrammeId: p.id }, { fromProgrammeId: p.id }, { plannedDeparture: { gte: start, lt: end } }] },
      select: { fromProgrammeId: true, toProgrammeId: true, plannedDeparture: true, segments: { orderBy: { position: "asc" }, select: { driverId: true } } },
    }),
    prisma.programme.findFirst({ where: { executiveId: p.executiveId, id: { not: p.id }, status: { notIn: ["DRAFT", "CANCELLED", "POSTPONED"] }, officialStart: { gte: p.officialStart } }, orderBy: { officialStart: "asc" }, select: { officialStart: true } }),
    driversOfDay(date, [p.executiveId]),
    prisma.programme.findUnique({ where: { id: p.id }, select: STAFF_ACCESS }),
  ]);
  const people = withDayDrivers(added.map((x) => ({ ...x, executiveId: p.executiveId })), [...drivers.values()]);
  // A private programme: only the staff it was given to are asked "Is it over?" (and may answer).
  const seeing = privacy ? staffRowsSeeing(privacy) : null;
  const there = staffAtEnd(
    { id: p.id, start: p.officialStart, end: p.officialEnd, next: next?.officialStart ?? null },
    people.map((x) => ({ driverId: x.driverId, from: x.startsAt, until: x.endsAt })),
    trips.map((t) => ({ ...t, departs: t.plannedDeparture, drivers: t.segments.map((s) => s.driverId) })),
  );
  return seeing ? new Set([...there].filter((id) => seeing.includes(id))) : there;
}

/** Their login, if any, lets them mark this programme. (Whether they are there: staffThere.) */
export const loginMarks = (who: StaffChat, p: Marked, now: Date) =>
  (who.executiveIds === null || who.executiveIds.includes(p.executiveId)) && (!who.staff || (who.staff.markProgrammes && programmeAllowed(who.staff, istDateKey(now), p)));

/** `tapped`: after an answer; a programme that goes on then shows until when. */
export function overCard(p: ProgrammeRow, tapped: boolean): OverCard {
  const state = offOf(p.status) ?? (p.status === "COMPLETED" ? "over" : tapped ? "longer" : "ask");
  return { id: p.id, title: p.title, venue: p.venue?.name ?? null, executive: executiveLabel(p.executive), start: p.officialStart, end: effectiveEnd(p), state };
}

/** The short notes shown when a button is tapped, in the person's language. */
const notes = (lang: TgLang) => {
  const two = say(lang);
  return {
    saved: two("സേവ് ചെയ്തു", "Saved"),
    already: two("നേരത്തേ രേഖപ്പെടുത്തി", "Already recorded"),
    notSaved: two("സേവ് ആയില്ല. ഓഫീസിനെ അറിയിക്കുക.", "Not saved. Please tell the office."),
    tapAgain: two("സേവ് ആയില്ല. വീണ്ടും അമർത്തുക.", "Not saved. Tap again."),
  };
};

/**
 * "Over" (minutes null) or "+15 / +30 / +45" tapped by somebody who is with the executive. Null when it
 * is not theirs to answer (any more), or not its time. Saved by the same rules as the web, and the
 * first answer counts: "Over" is refused for a minute after somebody made it longer.
 */
export async function tapProgramme(driverId: string, programmeId: string, minutes: number | null, fromEnd: Date | null): Promise<Tapped | null> {
  const [[who], before] = await Promise.all([staffChats(driverId), prisma.programme.findUnique({ where: { id: programmeId }, select: PROGRAMME })]);
  if (!who || !before || !before.executive.active || before.status === "DRAFT" || (minutes !== null && !fromEnd)) return null;
  const allows = async (p: Marked) => {
    const now = new Date();
    return overOpen({ start: p.officialStart, end: effectiveEnd(p) }, now) && loginMarks(who, p, now) && (await staffThere(p)).has(who.driverId);
  };
  if (!(await allows(before))) return null;
  // The least a staff login may do, also for somebody who works as a PA: their own rights are in the app.
  const actor: Actor = { id: who.userId, name: who.name, role: "staff", allows };
  let saved = false;
  let failed = false;
  if (isOpen(before.status)) {
    const last = minutes === null ? await prisma.programmeStatusEvent.findFirst({ where: { programmeId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { fromStatus: true, toStatus: true, createdAt: true } }) : null;
    if (last && last.fromStatus === last.toStatus && Date.now() - last.createdAt.getTime() < OVER_AFTER_ANSWER_MS) return { note: overTooSoon(who.lang), alert: true, message: null };
    try {
      if (minutes !== null) saved = (await extendProgrammeBy(actor, programmeId, minutes, { channel: "telegram", fromEnd: fromEnd! })).changed;
      else if (before.status === "ONGOING") saved = (await setProgrammeStatus(actor, programmeId, "COMPLETED", { channel: "telegram" })).result === "changed";
      else saved = (await recordProgrammeHeld(actor, programmeId, { channel: "telegram", overNow: true })).result === "changed";
    } catch (err) {
      if (!(err instanceof AuthorizationError)) console.error("Telegram programme button failed:", err instanceof Error ? err.message : err);
      failed = true;
    }
  }
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: PROGRAMME });
  if (!p) return null;
  // Refused because somebody else answered at the same moment: theirs is shown, like any earlier answer.
  if (failed && p.status === before.status && effectiveEnd(p).getTime() === effectiveEnd(before).getTime()) return { note: notes(who.lang).notSaved, alert: true, message: null };
  // "Over" tapped while somebody changed it: it is still open, so the question stays as it is.
  if (minutes === null && !saved && isOpen(p.status)) return { note: tripRefused("busy", who.lang), alert: true, message: null };
  const card = overCard(p, true);
  return { note: saved ? notes(who.lang).saved : notes(who.lang).already, alert: false, saved, message: { text: overText(card, who.lang), keyboard: overKeyboard(card, who.lang) } };
}

/** "Arrived" comes up where "Departed" was: a second tap this soon is not an arrival. */
const ARRIVE_AFTER_MS = 2 * 60_000;

/** "Departed" / "Arrived" tapped in a driver's chat. Every check is made again; the first tap counts. */
export async function tapTrip(driverId: string, end: TripEnd, journeyId: string): Promise<Tapped> {
  const [who] = await staffChats(driverId);
  if (!who) return { note: tripRefused("not-yours", "both"), alert: true, message: null };
  const words = notes(who.lang);
  let note = words.saved;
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
    if ("already" in r) note = words.already;
  } catch (err) {
    if (!(err instanceof TripRefusal)) {
      console.error("Telegram trip button failed:", err instanceof Error ? err.message : err);
      return { note: err instanceof AuthorizationError ? err.message : words.tapAgain, alert: true, message: null };
    }
    note = tripRefused(err.code, who.lang);
    alert = true;
  }
  // The message shows how the trip stands now, also after a refusal (cancelled, already marked).
  const j = await prisma.journey.findUnique({ where: { id: journeyId }, select: TRIP });
  if (!j || !drives(who, j, new Date())) return { note, alert, message: null };
  const card = tripCard(who, j);
  return { note, alert, saved: note === words.saved, message: { text: tripText(card, who.lang), keyboard: tripKeyboard(card, who.lang) } };
}
