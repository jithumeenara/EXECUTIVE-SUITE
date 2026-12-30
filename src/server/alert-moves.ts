import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isSitting } from "@/lib/kinds";
import type { Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { ON_THE_SPOT, arrivedYetKey, isLaterRound, leftYetKey, overYetKey, truthOf } from "@/lib/alerts";
import { dueForOver, dueForPaper, dueForTrip, leaveAsk, type Due, type DueTrip } from "@/lib/alert-due";
import { prisma } from "@/lib/db";
import { dueAt, longerUntil, stillAt } from "@/lib/programme-rules";
import { formatTime, istDateKey } from "@/lib/time";
import { attendIn } from "@/server/trip-marks";
import { tripView } from "@/server/trips";

// "Left yet?", "arrived?" and "left from there?" of every programme, and what ends soon of the
// vehicles and drivers (owner, 26 Dec 2026). The rules are in src/lib/alert-due.ts.

type Tx = Prisma.TransactionClient;
const HOUR = 3_600_000;
const ON = { OR: [{ invitation: null }, { invitation: "accepted" }] };

export async function dueMoves(now: Date, lead: number): Promise<Due[]> {
  const rows = await prisma.programme.findMany({
    where: {
      endsAt: { gt: new Date(now.getTime() - 5 * HOUR) },
      // Also those the app itself marked attended: "left from there?" is still asked.
      AND: [ON, { OR: [{ status: "planned" }, { status: "attended", statusById: null }] }, { OR: [{ startsAt: { lt: new Date(now.getTime() + 24 * HOUR) } }, { trip: { legs: { some: { departsAt: { gt: now, lt: new Date(now.getTime() + 4 * HOUR) } } } } }] }],
    },
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, overAt: true, place: { select: { name: true } }, trip: { select: { departedAt: true, arrivedAt: true, legs: { where: { cancelledAt: null, OR: [{ boardedAt: { not: null } }, { landedAt: { not: null } }] }, select: { departsAt: true } } } } },
    orderBy: { startsAt: "asc" },
    take: 60,
  });
  if (!rows.length) return [];
  const open = new Map((await prisma.alert.findMany({ where: { state: "open", kind: { in: [...ON_THE_SPOT] }, programmeId: { in: rows.map((r) => r.id) } }, select: { key: true, sendFrom: true } })).map((a) => [truthOf(a.key), a]));
  const out: Due[] = [];
  const seen: { p: (typeof rows)[number]; trip: DueTrip | null; putOff: boolean }[] = [];
  for (const p of rows) {
    const due = dueAt(p);
    const left = open.get(leftYetKey(p.id, due));
    const arrived = open.get(arrivedYetKey(p.id, due));
    const t = p.trip?.arrivedAt ? null : await tripView(p.id, now);
    let trip: DueTrip | null = null;
    if (t) {
      const there = t.legs.filter((l) => l.departsAt < due);
      trip = {
        programmeId: p.id,
        title: p.title,
        private: p.kind === "private",
        place: p.place?.name ?? null,
        startsAt: p.startsAt,
        reachAt: p.reachAt,
        endsAt: p.endsAt,
        leaveBy: t.askLeave,
        leaveHidden: !t.leaveBy,
        noTravel: t.minutes === 0,
        // Who got on the flight or train there has left.
        departed: !!t.departedAt || !!p.trip?.legs.some((l) => l.departsAt < due),
        departedAt: t.departedAt,
        // With a flight or train its landing counts, not the road.
        minutes: there.length ? 0 : t.minutes,
        leg: there[0] ? { ...there[0], leaveBy: there[0].mode === "flight" || there[0].mode === "train" ? t.legsLeave : null } : null,
        taken: t.pause?.taken ?? null,
        landing: t.legsReach,
        open: { left: !!left, leftAgain: left && isLaterRound(left.key) ? left.sendFrom : null, arrived: !!arrived },
      };
      // Somebody who has left from there was there.
      const d = p.overAt ? null : dueForTrip(trip, now, lead);
      if (d) out.push(d);
    }
    seen.push({ p, trip, putOff: !!arrived && arrived.sendFrom > now });
  }
  for (const [i, { p, putOff }] of seen.entries()) {
    if (p.startsAt > now) continue;
    // The next one of the day; late in the evening also one soon after twelve.
    const next = seen.slice(i + 1).find((x) => istDateKey(x.p.startsAt) === istDateKey(p.startsAt) || x.p.startsAt.getTime() < p.endsAt.getTime() + 3 * HOUR);
    const moved = next && (next.p.trip?.departedAt || next.p.trip?.arrivedAt || !next.trip || (next.trip.noTravel && !next.trip.leg));
    const d = dueForOver(
      {
        programmeId: p.id,
        title: p.title,
        private: p.kind === "private",
        place: p.place?.name ?? null,
        startsAt: p.startsAt,
        endsAt: p.endsAt,
        arrivedAt: p.trip?.arrivedAt ?? null,
        over: !!p.overAt,
        open: open.has(overYetKey(p.id, p.startsAt)),
        onTheWay: putOff,
        nextAsk: !next ? null : moved ? 0 : leaveAsk(next.trip!, lead),
      },
      now,
    );
    if (d) out.push(d);
  }
  return out;
}

const day = (k: string, add = 0) => new Date(Date.parse(`${k}T00:00:00Z`) + add * 24 * HOUR);
const key = (d: Date) => d.toISOString().slice(0, 10);

/** Papers of vehicles in use, and licences of people who drive, that end within 30 days. */
export async function duePapers(today: string, now: Date): Promise<Due[]> {
  const [papers, drivers] = await Promise.all([
    prisma.vehiclePaper.findMany({ where: { validUntil: { gte: day(today), lte: day(today, 30) }, vehicle: { active: true } }, select: { id: true, kind: true, label: true, validUntil: true, vehicle: { select: { id: true, name: true, defaultDriverId: true } } }, take: 200 }),
    prisma.person.findMany({ where: { active: true, deletedAt: null, role: "driver", licenceUntil: { gte: day(today), lte: day(today, 30) } }, select: { id: true, name: true, licenceUntil: true }, take: 200 }),
  ]);
  return [
    ...papers.map((p) => dueForPaper({ id: p.id, on: key(p.validUntil!), paper: p.kind, label: p.label || null, vehicle: p.vehicle.name, person: null, vehicleId: p.vehicle.id, personId: null, driverId: p.vehicle.defaultDriverId }, today, now)),
    ...drivers.map((p) => dueForPaper({ id: `licence-${p.id}`, on: key(p.licenceUntil!), paper: "licence", label: null, vehicle: null, person: p.name, vehicleId: null, personId: p.id, driverId: p.id }, today, now)),
  ].filter((d) => d !== null);
}

/**
 * "So much longer": the programme they are still at (`stillAt`) is counted until then, also past
 * midnight (`longerUntil`). Only the assumed end moves, never the official time. At none: only the question comes
 * later. Its row is locked here, before the alert, as everywhere; what comes back makes it longer.
 */
export async function lockForLonger(tx: Tx, a: { kind: string; programmeId: string | null }, d: Doer, now: Date): Promise<((until: Date) => Promise<void>) | null> {
  if (!a.programmeId || a.kind === "arrivedYet") return null;
  const me = await tx.programme.findUnique({ where: { id: a.programmeId }, select: { id: true, startsAt: true, kind: true } });
  if (!me) return null;
  const there = async () => stillAt(await tx.programme.findMany({ where: { ...ON, status: { in: ["planned", "attended"] }, id: { not: me.id }, startsAt: { gte: new Date(now.getTime() - 24 * HOUR), lt: me.startsAt, lte: now } }, select: { id: true, kind: true, startsAt: true, endsAt: true, overAt: true, placeId: true, trip: { select: { departedAt: true, arrivedAt: true } } } }), now);
  const at = a.kind === "overYet" ? me : await there();
  // The end of a sitting was typed by the office: it is only asked again later.
  if (!at || isSitting(at.kind)) return null;
  await tx.$queryRaw`SELECT "id" FROM "programmes" WHERE "id" = ${at.id}::uuid FOR UPDATE`;
  // Somebody may have marked "left from there" while this waited.
  if (at !== me && (await there())?.id !== at.id) return null;
  return async (until) => {
    const to = longerUntil(at.startsAt, until, now);
    const p = await tx.programme.findUnique({ where: { id: at.id }, select: { title: true, endsAt: true, overAt: true, status: true } });
    // They have left from the last one: they are at none now, and an older one is not meant.
    if (!p || p.overAt || !["planned", "attended"].includes(p.status) || p.endsAt >= to) return;
    await tx.programme.update({ where: { id: at.id }, data: { endsAt: to, endSaid: false } });
    // They are there still: not "attended" yet.
    await attendIn(tx, at.id, now);
    await audit(tx, d.actor, d.via, { action: "programme.longer", entityType: "programme", entityId: at.id, summary: `${p.title}: they are there longer`, before: { until: formatTime(p.endsAt) }, after: { until: formatTime(to) } });
  };
}
