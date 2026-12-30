import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { HERE_FRESH_MIN } from "@/lib/km-left";
import { dueAt } from "@/lib/programme-rules";
import { liveEnds, packPlace, readPlace, type LivePlace } from "@/lib/live-place";
import { istDateKey, istDayRange } from "@/lib/time";
import { audit } from "@/server/audit";
import { homeCarsOf } from "@/server/day-cars";
import type { Doer } from "@/server/alert-settle";

// Where somebody going along is now, while they share it in Telegram (owner, 26 Dec 2026). They
// switch it on and off themselves. Only the last place is kept, sealed; it goes when they stop, when
// they are taken off the trips, or when the journey is over, also past midnight. Logins only. The history says on and off, never where.

type Link = { id: string; userId: string | null; personId: string | null };
const HELD = { status: { notIn: ["cancelled", "postponed"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };

/** A private programme's trip counts for nobody here: it neither keeps nor shows a place. */
const LIVE = { ...HELD, kind: { not: "private" } };

const HOURS = (now: Date, n: number) => new Date(now.getTime() + n * 3_600_000);

/**
 * Everybody still on a journey that began the day before: shared yesterday, it goes on until that journey is
 * over (owner, 27 Dec 2026), and not because they travel again in the morning. At a programme or up to three
 * hours after it (the way home), on the way to one, or on a flight or train.
 */
const stillOut = (now: Date) => {
  const lately = HOURS(now, -3);
  const soon = HOURS(now, 2);
  return [
    { programme: { startsAt: { lt: soon }, OR: [{ overAt: { gt: lately } }, { overAt: null, endsAt: { gt: lately } }] } },
    { departedAt: { gt: HOURS(now, -24) }, arrivedAt: null, programme: { overAt: null, endsAt: { gt: lately } } },
    { legs: { some: { cancelledAt: null, departsAt: { lt: soon }, arrivesAt: { gt: lately } } } },
  ];
};

/** The people list's ids of everybody travelling today or just now: driver or going along. `out`: still on yesterday's journey only. */
async function onTrips(now: Date, out = false): Promise<Set<string>> {
  const { start, end } = istDayRange(istDateKey(now));
  // A journey over midnight belongs to the day it is made on too: on the way there late in the evening, on the way
  // home after twelve, a night train.
  const [soon, lately] = [new Date(now.getTime() + 6 * 3_600_000), new Date(now.getTime() - 3 * 3_600_000)];
  const trips = await prisma.trip.findMany({
    where: { programme: LIVE, OR: out ? stillOut(now) : [{ programme: { startsAt: { gte: start, lt: end } } }, { programme: { startsAt: { lt: soon }, endsAt: { gt: lately } } }, { legs: { some: { cancelledAt: null, departsAt: { lt: soon }, arrivesAt: { gt: lately } } } }] }, select: { driverId: true, people: { select: { personId: true } } } });
  return new Set([...trips.flatMap((t) => [MEMBER, ...(t.driverId ? [t.driverId] : []), ...t.people.map((p) => p.personId)]), ...(await fetching(now))]);
}

/** Who fetches them from a flight or train soon: the driver named there, or the one of the car from home (owner, 30 Dec 2026). */
async function fetching(now: Date): Promise<string[]> {
  const legs = await prisma.tripLeg.findMany({
    where: { cancelledAt: null, mode: { in: ["flight", "train"] }, rideState: { not: "no" }, arrivesAt: { gt: HOURS(now, -3), lt: HOURS(now, 6) }, OR: [{ tripId: null, OR: [{ cancelledForId: null }, { cancelledFor: { kind: { not: "private" } } }] }, { trip: { programme: LIVE } }] },
    select: { id: true, pickupPersonId: true, pickupName: true },
  });
  const home = await homeCarsOf(legs.filter((l) => !l.pickupPersonId && !l.pickupName).map((l) => l.id), now);
  return legs.flatMap((l) => l.pickupPersonId ?? home.get(l.id)?.driverId ?? []);
}

/**
 * A private programme is about now: from when they leave for it (else two hours before) until an hour after it
 * is marked over or they left for the next one. While nobody marks either, it may still go on: up to twelve
 * hours from its start. Nobody's place is shown then, for whoever is with the member would tell where it is.
 */
export async function privateNow(now: Date, db: Pick<Prisma.TransactionClient, "programme" | "trip"> = prisma): Promise<boolean> {
  const rows = await db.programme.findMany({
    where: { AND: [HELD, { OR: [{ overAt: { gt: HOURS(now, -1) } }, { overAt: null, endsAt: { gt: HOURS(now, -1) } }, { overAt: null, startsAt: { gt: HOURS(now, -12) } }] }], kind: "private", startsAt: { lt: HOURS(now, 24) } },
    select: { id: true, startsAt: true, reachAt: true, overAt: true, trip: { select: { departedAt: true, legs: { where: { cancelledAt: null }, select: { departsAt: true } } } } },
  });
  const about = rows.filter((p) => {
    const from = [HOURS(dueAt(p), -2), ...(p.trip?.departedAt ? [p.trip.departedAt] : []), ...(p.trip?.legs ?? []).map((l) => HOURS(l.departsAt, -2))];
    return from.some((x) => x <= now);
  });
  for (const p of about) {
    if (p.overAt) return true;
    const next = await db.trip.findFirst({ where: { programmeId: { not: p.id }, departedAt: { gte: p.startsAt }, programme: { ...HELD, startsAt: { gte: p.startsAt } } }, orderBy: { departedAt: "asc" }, select: { departedAt: true } });
    if (!next?.departedAt || next.departedAt > HOURS(now, -1)) return true;
  }
  return false;
}

/** Whether somebody who began to share then may still be seen. */
async function travelling(now: Date): Promise<(person: string, startedAt: Date) => boolean> {
  const [today, night] = await Promise.all([onTrips(now), onTrips(now, true)]);
  return (person, startedAt) => (istDateKey(startedAt) === istDateKey(now) ? today : night).has(person);
}

/** The member's own login has no row in the people list: always on the way of the day. */
const MEMBER = "member";
/** The row in the people list behind a chat. */
const personOf = async (l: { userId: string | null; personId: string | null }) => l.personId ?? (l.userId && (await prisma.user.count({ where: { id: l.userId, active: true, alertLabel: "executive" } })) ? MEMBER : l.userId ? ((await prisma.person.findFirst({ where: { userId: l.userId, active: true }, select: { id: true } }))?.id ?? null) : null);

const entityOf = (l: Link, person: string | null) => (person && person !== MEMBER ? { entityType: "person", entityId: person } : { entityType: "user", entityId: l.userId! });

/** One place from Telegram. "on": the sharing has just begun; "notFor": nobody who travels today, so nothing is kept. */
export async function keepPlace(link: Link, d: Doer, m: { messageId: number; place: LivePlace; period: number; startedAt: Date; at: Date }, now = new Date()): Promise<"on" | "kept" | "notFor" | "over"> {
  const endsAt = liveEnds(m.startedAt, m.period);
  if (endsAt <= now) {
    await prisma.livePlace.deleteMany({ where: { linkId: link.id, messageId: m.messageId } });
    return "over";
  }
  const person = await personOf(link);
  if (!person || !(await travelling(now))(person, m.startedAt)) {
    await prisma.livePlace.deleteMany({ where: { linkId: link.id } });
    return "notFor";
  }
  const data = { messageId: m.messageId, placeSealed: sealField(packPlace(m.place), FIELD.livePlace)!, seenAt: m.at, endsAt };
  return prisma.$transaction(async (tx) => {
    // One after the other for this chat; the link may have ended meanwhile.
    const [still] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "telegram_links" WHERE "id" = ${link.id}::uuid FOR UPDATE`;
    if (!still) return "over";
    const old = await tx.livePlace.findUnique({ where: { linkId: link.id }, select: { messageId: true, seenAt: true } });
    if (old && (old.messageId > m.messageId || (old.messageId === m.messageId && old.seenAt > m.at))) return "kept";
    await tx.livePlace.upsert({ where: { linkId: link.id }, create: { linkId: link.id, startedAt: m.startedAt, ...data }, update: { startedAt: m.startedAt, ...data } });
    if (old) return "kept";
    await audit(tx, d.actor, "telegram", { action: "live.on", ...entityOf(link, person), summary: `${d.actor.name}: live location on` });
    return "on";
  });
}

/** They stopped sharing. */
export async function endPlace(link: Link, d: Doer, messageId: number): Promise<boolean> {
  const person = await personOf(link);
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.livePlace.deleteMany({ where: { linkId: link.id, messageId } });
    if (count) await audit(tx, d.actor, "telegram", { action: "live.off", ...entityOf(link, person), summary: `${d.actor.name}: live location off` });
    return count > 0;
  });
}

/** Worker: whatever is over, or belongs to somebody who no longer travels today. */
export async function dropPlaces(now: Date): Promise<number> {
  const rows = await prisma.livePlace.findMany({ select: { linkId: true, startedAt: true, endsAt: true, link: { select: { userId: true, personId: true } } } });
  if (!rows.length) return 0;
  const on = await travelling(now);
  const gone: string[] = [];
  for (const r of rows) {
    const person = r.endsAt > now ? await personOf(r.link) : null;
    if (!person || !on(person, r.startedAt)) gone.push(r.linkId);
  }
  return gone.length ? (await prisma.livePlace.deleteMany({ where: { linkId: { in: gone } } })).count : 0;
}

const WHO = { user: { select: { name: true, active: true } }, person: { select: { name: true, active: true } } } as const;

/** Who shares now: names and when last seen, for the pages of a login. The place itself is not in it. */
export async function placesNow(now: Date): Promise<{ id: string; name: string; seenAt: Date }[]> {
  const rows = await prisma.livePlace.findMany({ where: { endsAt: { gt: now } }, orderBy: { startedAt: "asc" }, select: { linkId: true, startedAt: true, seenAt: true, link: { select: { userId: true, personId: true, ...WHO } } } });
  if (!rows.length || (await privateNow(now))) return [];
  const on = await travelling(now);
  const out: { id: string; name: string; seenAt: Date }[] = [];
  for (const r of rows) {
    const who = r.link.user ?? r.link.person;
    const person = who?.active ? await personOf(r.link) : null;
    if (person && on(person, r.startedAt)) out.push({ id: r.linkId, name: who!.name, seenAt: r.seenAt });
  }
  return out;
}

/** The newest place shared by one of these people, or by the member. */
export async function liveOnTrip(people: readonly string[], now: Date): Promise<{ place: LivePlace | null; seenAt: Date; mapId: string } | null> {
  const row = await prisma.livePlace.findFirst({
    where: { endsAt: { gt: now }, link: { OR: [{ person: { id: { in: [...people] }, active: true } }, { user: { active: true, OR: [{ alertLabel: "executive" }, { person: { id: { in: [...people] }, active: true } }] } }] } },
    orderBy: { seenAt: "desc" },
    select: { linkId: true, seenAt: true, placeSealed: true },
  });
  if (!row || (await privateNow(now))) return null;
  return { place: readPlace(openField(row.placeSealed, FIELD.livePlace)), seenAt: row.seenAt, mapId: row.linkId };
}

/** Worker: a place sent from the way goes when they are there, when it is off, or after three hours. */
export const dropHere = async (now: Date) =>
  (await prisma.trip.updateMany({ where: { hereAt: { not: null }, OR: [{ hereAt: { lt: HOURS(now, -3) } }, { departedAt: null }, { arrivedAt: { not: null } }, { programme: { OR: [{ status: { in: ["cancelled", "postponed"] } }, { kind: "private" }] } }] }, data: { hereSealed: null, hereAt: null } })).count;

/** The last place of one of them, or the one sent from the way (the trip's id). The caller has checked the sign-in. */
export async function placeOf(id: string, now: Date): Promise<LivePlace | null> {
  const trip = await prisma.trip.findFirst({ where: { id, hereAt: { gte: new Date(now.getTime() - HERE_FRESH_MIN * 60_000) }, departedAt: { not: null }, arrivedAt: null, programme: LIVE }, select: { hereSealed: true } });
  if (trip) return (await privateNow(now)) ? null : readPlace(openField(trip.hereSealed, FIELD.livePlace));
  if (!(await placesNow(now)).some((x) => x.id === id)) return null;
  const row = await prisma.livePlace.findUnique({ where: { linkId: id }, select: { placeSealed: true } });
  return row ? readPlace(openField(row.placeSealed, FIELD.livePlace)) : null;
}
