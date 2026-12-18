import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import type { TgLang } from "@/lib/tg-lang";
import { LIVE_GONE_MS, liveWords, liveFor, liveUntil, pointText, readPoint, type LiveFor, type LiveRole } from "@/lib/live-location";
import { placeMapUrl } from "@/lib/google-maps";
import { istDateKey, istDayRange, minutesBetween, parseDateKey } from "@/lib/time";
import type { Point } from "@/lib/travel-estimate";
import { driversOfDay } from "@/server/day-drivers";
import { embedKey } from "@/server/google-maps";
import { executiveIdsFor } from "@/server/visibility";
import { lockTelegramChat } from "@/server/telegram/links";
import { staffChats, withDayDrivers } from "@/server/telegram/staff-chats";
import type { Role } from "@/lib/permissions";
import { executiveLabel } from "@/lib/executive-label";
import { BUSY_STATUSES, fullWhere, journeyWhere, seesAllPrivate, type PlanViewer } from "@/server/programme-privacy";

// Live location: what somebody shares with the bot on Telegram, kept as one sealed position for each
// chat (live_locations) and shown to the office of that executive only. Written over, never added to;
// removed when the person stops, when the time is up, or when the trips of the day are over. The
// position is never in the audit log, a message or the server log.

/** A person: their staff row when they have one, else their account. */
export type LivePerson = { driverId: string; userId: null } | { driverId: null; userId: string };

/** Whose day their position belongs to at this moment. Read from the database every time. */
async function dayOf(who: LivePerson, began: Date, now: Date): Promise<LiveFor> {
  const date = istDateKey(now);
  const { start, end } = istDayRange(date);
  let scope: string[] | null;
  let self: string[] = [];
  if (who.driverId) {
    const [chat] = await staffChats(who.driverId);
    if (!chat) return { none: "not-today" };
    scope = chat.executiveIds;
  } else {
    const user = await prisma.user.findUnique({ where: { id: who.userId! }, select: { id: true, role: true } });
    if (!user) return { none: "not-today" };
    scope = await executiveIdsFor({ id: user.id, role: user.role as Role });
    if (user.role === "executive") self = (await prisma.executive.findMany({ where: { userId: user.id, active: true }, select: { id: true } })).map((e) => e.id);
  }
  const allowed = (executiveId: string) => scope === null || scope.includes(executiveId);
  const [added, drivers] = await Promise.all([
    prisma.dayPerson.findMany({ where: { date: parseDateKey(date)!, ...(who.driverId ? { driverId: who.driverId } : { userId: who.userId }), executive: { active: true } }, orderBy: { createdAt: "asc" }, select: { executiveId: true, driverId: true, startsAt: true, endsAt: true } }),
    who.driverId ? driversOfDay(date) : null,
  ]);
  const people = withDayDrivers(added, drivers ? [...drivers.values()].filter((d) => d.driver?.id === who.driverId) : []).filter((p) => allowed(p.executiveId));
  const trips = (
    await prisma.journey.findMany({
      where: {
        status: { not: "CANCELLED" },
        executive: { active: true },
        AND: [
          // Today's, and one that left earlier and is still on its way (past midnight).
          { OR: [{ plannedDeparture: { gte: start, lt: end } }, { actualDeparture: { not: null, gt: new Date(now.getTime() - 24 * 3600_000) }, actualArrival: null }] },
          { OR: [{ executiveId: { in: [...self, ...people.map((p) => p.executiveId)] } }, ...(who.driverId ? [{ segments: { some: { driverId: who.driverId } } }] : [])] },
        ],
      },
      select: { executiveId: true, plannedDeparture: true, actualDeparture: true, actualArrival: true, segments: { select: { driverId: true } } },
    })
  ).filter((t) => allowed(t.executiveId));
  return liveFor(
    {
      self,
      people: people.map((p) => ({ executiveId: p.executiveId, from: p.startsAt, until: p.endsAt })),
      trips: trips.map((t) => ({ executiveId: t.executiveId, departs: t.plannedDeparture, left: t.actualDeparture, arrived: t.actualArrival, mine: who.driverId !== null && t.segments.some((s) => s.driverId === who.driverId) })),
    },
    now,
    began,
  );
}

const NAMES = { user: { select: { name: true } }, driver: { select: { name: true } }, executive: { select: { name: true, designation: true } } } as const;
const nameOf = (r: { user: { name: string } | null; driver: { name: string } | null }) => r.driver?.name ?? r.user?.name ?? "";

/** Removes what this chat shared (all of it, or only one message's). True when there was something. */
async function forget(where: { chatId: string; messageId?: number } | { id: string }, why: string, actorId: string | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // After a position that is being written at this moment, not before it.
    if ("chatId" in where) await lockTelegramChat(tx, where.chatId);
    const row = await tx.liveLocation.findFirst({ where, select: { id: true, executiveId: true, ...NAMES } });
    if (!row || (await tx.liveLocation.deleteMany({ where: { id: row.id } })).count === 0) return false;
    await audit(tx, { actorId, action: "live.stop", entityType: "executive", entityId: row.executiveId, summary: `Live location of ${nameOf(row)} ended: ${why}` });
    return true;
  });
}

export interface SharedPosition extends Point {
  chatId: string;
  /** The language of the answer (default both). */
  lang?: TgLang;
  messageId: number;
  /** When the sharing began, and when this position was sent. */
  sentAt: Date;
  at: Date;
  accuracy: number | undefined;
  /** Seconds; missing once the person stopped sharing. */
  period: number | undefined;
  /** An update of a position shared before (nothing is answered to it). */
  edit: boolean;
}

/** The last sharing each chat stopped (in memory): an update that comes in late must not bring it back. */
const stopped = new Map<string, number>();

/** A position that came in from a linked chat. Returns what to answer, or null. */
export async function shareLive(who: LivePerson, p: SharedPosition, now = new Date()): Promise<string | null> {
  const LIVE_WORDS = liveWords(p.lang ?? "both");
  if (!p.edit && p.period === undefined) return LIVE_WORDS.notLive;
  const until = liveUntil(p.sentAt, p.period, now);
  if (!until) {
    // Stopped by the person, or its time is up. Another, newer sharing in this chat stays.
    if (stopped.size > 5000) stopped.clear();
    stopped.set(p.chatId, Math.max(p.messageId, stopped.get(p.chatId) ?? 0));
    await forget({ chatId: p.chatId, messageId: p.messageId }, "stopped by the person", who.userId);
    return null;
  }
  if (p.messageId <= (stopped.get(p.chatId) ?? 0)) return null;
  const at = p.at > now ? now : p.at;
  if (now.getTime() - at.getTime() > LIVE_GONE_MS) return null; // an old update that comes in late
  const whose = await dayOf(who, p.sentAt, now);
  if ("none" in whose) {
    await forget({ chatId: p.chatId }, whose.none === "over" ? "today's trips are over" : "not on anybody's day now", who.userId);
    return p.edit ? null : LIVE_WORDS[whose.none];
  }
  const data = {
    messageId: p.messageId,
    executiveId: whose.executiveId,
    userId: who.userId,
    driverId: who.driverId,
    role: whose.role,
    positionSealed: sealField(pointText(p), FIELD.livePosition)!,
    accuracyM: p.accuracy === undefined ? null : Math.round(p.accuracy),
    seenAt: at,
    until,
  };
  return prisma.$transaction(async (tx) => {
    await lockTelegramChat(tx, p.chatId);
    if (p.messageId <= (stopped.get(p.chatId) ?? 0)) return null; // stopped while this one was looked at
    const before = await tx.liveLocation.findUnique({ where: { chatId: p.chatId }, select: { id: true, messageId: true, executiveId: true, seenAt: true } });
    // Updates may overtake each other, and an older message may still be running: the newest counts.
    if (before && (before.messageId > p.messageId || (before.messageId === p.messageId && before.seenAt > at))) return null;
    const row = await tx.liveLocation.upsert({ where: { chatId: p.chatId }, create: { chatId: p.chatId, sharedAt: p.sentAt, ...data }, update: { ...data, sharedAt: p.sentAt }, select: NAMES });
    if (before?.messageId === p.messageId && before.executiveId === whose.executiveId) return null;
    await audit(tx, { actorId: who.userId, action: "live.start", entityType: "executive", entityId: whose.executiveId, summary: `${nameOf(row)} shares live location with the office of ${row.executive.name} (Telegram)` });
    return p.edit ? null : LIVE_WORDS.started(executiveLabel(row.executive));
  });
}

/** Run by the worker every minute: lets go of every position that has no reason to be kept any more. */
export async function endLiveLocations(now = new Date()): Promise<number> {
  const rows = await prisma.liveLocation.findMany({ select: { id: true, chatId: true, userId: true, driverId: true, sharedAt: true, seenAt: true, until: true } });
  const linked = await linkedChats(rows.map((r) => r.chatId));
  let ended = 0;
  for (const r of rows) {
    let why: string | null = null;
    if (!linked.has(r.chatId)) why = "the Telegram chat is not linked any more";
    else if (r.until <= now) why = "its time was up";
    else if (now.getTime() - r.seenAt.getTime() > LIVE_GONE_MS) why = "no position for half an hour";
    else {
      const whose = await dayOf(r.driverId ? { driverId: r.driverId, userId: null } : { driverId: null, userId: r.userId! }, r.sharedAt, now);
      if ("none" in whose) why = whose.none === "over" ? "today's trips are over" : "not on anybody's day now";
    }
    if (why && (await forget({ id: r.id }, why, null))) ended++;
  }
  return ended;
}

async function linkedChats(chatIds: string[]): Promise<Set<string>> {
  if (chatIds.length === 0) return new Set();
  const where = { chatId: { in: chatIds } };
  const [a, b] = await Promise.all([prisma.telegramLink.findMany({ where, select: { chatId: true } }), prisma.driverTelegramLink.findMany({ where, select: { chatId: true } })]);
  return new Set([...a, ...b].map((l) => l.chatId));
}

export interface LiveView extends Point {
  id: string;
  name: string;
  role: LiveRole;
  /** Minutes since this position. */
  ago: number;
  accuracy: number | null;
  /** A map of it for the page (only with the office's map key). */
  map: string | null;
}

/** Around a private programme or trip, positions say where it is: from this long before it until this long after. */
const PRIVATE_BEFORE_MS = 3 * 3600_000;
const PRIVATE_AFTER_MS = 3600_000;

/**
 * Something private of this executive around now that this person does not see whole: a private
 * programme from 3 h before its start (waiting, the drive there) to 1 h after its end (a position
 * stays shown 30 minutes), or marked En route or Ongoing (running over, nobody wrote how long); a trip
 * to or from one from 1 h before it leaves to 1 h after it arrives, or under way. A position then
 * would show where it is, so nobody's is shown to them.
 */
async function privateNow(executiveId: string, viewer: PlanViewer, now: Date): Promise<boolean> {
  if (seesAllPrivate(viewer)) return false;
  const soon = new Date(now.getTime() + PRIVATE_BEFORE_MS);
  const lately = new Date(now.getTime() - PRIVATE_AFTER_MS);
  const day = new Date(now.getTime() - 24 * 3600_000);
  const [programmes, trips] = await Promise.all([
    prisma.programme.count({
      where: {
        executiveId,
        privacy: { not: "OPEN" },
        status: { in: [...BUSY_STATUSES] },
        NOT: fullWhere(viewer),
        OR: [
          // Marked En route or Ongoing (either only on its own day): hidden however far the start is.
          { status: { in: ["EN_ROUTE", "ONGOING"] }, officialStart: { gte: day } },
          { officialStart: { lte: soon }, OR: [{ officialEnd: { gte: lately } }, { expectedEnd: { gte: lately } }] },
        ],
      },
    }),
    prisma.journey.count({
      where: {
        executiveId,
        status: { not: "CANCELLED" },
        NOT: journeyWhere(viewer),
        OR: [
          { status: "IN_PROGRESS", plannedDeparture: { gte: day } },
          { plannedDeparture: { lte: new Date(now.getTime() + PRIVATE_AFTER_MS) }, plannedArrival: { gte: lately } },
        ],
      },
    }),
  ]);
  return programmes + trips > 0;
}

/** Who shares a position on this executive's day now, as `viewer` may see it. The caller has checked that it is the office and may see the executive. */
export async function liveNow(executiveId: string, viewer: PlanViewer, now = new Date()): Promise<LiveView[]> {
  if (await privateNow(executiveId, viewer, now)) return [];
  const rows = await prisma.liveLocation.findMany({ where: { executiveId, until: { gt: now }, seenAt: { gt: new Date(now.getTime() - LIVE_GONE_MS) } }, orderBy: { sharedAt: "asc" }, select: { id: true, chatId: true, role: true, positionSealed: true, accuracyM: true, seenAt: true, ...NAMES } });
  if (rows.length === 0) return [];
  const [linked, key] = await Promise.all([linkedChats(rows.map((r) => r.chatId)), embedKey()]);
  return rows.flatMap((r): LiveView[] => {
    const p = linked.has(r.chatId) ? readPoint(openField(r.positionSealed, FIELD.livePosition)) : null;
    return p ? [{ id: r.id, name: nameOf(r), role: r.role as LiveRole, ago: Math.max(0, minutesBetween(r.seenAt, now)), accuracy: r.accuracyM, ...p, map: placeMapUrl(key, p) }] : [];
  });
}
