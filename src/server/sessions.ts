import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { wayKey } from "@/lib/journey-due";
import type { SessionDay } from "@/lib/session-edit";
import { addDaysKey, istDateKey, istDayRange, parseISTDateTime, toInputDateTime } from "@/lib/time";
import { ticketLines } from "@/lib/trip-troubles";
import { DELHI_REACH_DAYS, MAX_DELHI_DAYS } from "@/lib/where-now";
import { audit } from "@/server/audit";
import { inheritCrew } from "@/server/day-crew";
import { visitsFrom } from "@/server/journeys";
import { SITTING } from "@/server/parliament";

// The sessions of the member's house as a whole (owner, 26 Dec 2026): its days one after another, a
// weekend or a holiday between them. Days that are over are not part of it here.

type Db = Pick<Prisma.TransactionClient, "programme">;
type Tx = Prisma.TransactionClient;

export interface SessionView {
  days: SessionDay[];
  /** The days as they were read: another one means somebody changed something meanwhile. */
  digest: string;
}
export interface SessionRow extends SessionDay {
  title: string;
  placeId: string | null;
  startsAt: Date;
  reachAt: Date | null;
  tickets: Parameters<typeof ticketLines>[0];
}

const hm = (d: Date) => toInputDateTime(d).slice(11, 16);
/** How far back a session that is still going on may have begun. */
const BACK_DAYS = 90;

export async function sessionRows(db: Db, kind: string, now = new Date()): Promise<{ rows: SessionRow[]; digest: string }[]> {
  const today = istDateKey(now);
  const found = await db.programme.findMany({
    where: { ...SITTING, kind, startsAt: { gte: istDayRange(addDaysKey(today, -BACK_DAYS)).start, lt: istDayRange(addDaysKey(today, DELHI_REACH_DAYS + MAX_DELHI_DAYS)).end } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: { id: true, version: true, title: true, placeId: true, startsAt: true, reachAt: true, endsAt: true, overAt: true, status: true, quiet: true, trip: { select: { departedAt: true, arrivedAt: true, legs: { where: { cancelledAt: null, mode: { in: ["flight", "train"] } }, orderBy: { departsAt: "asc" }, select: { mode: true, carrier: true, fromText: true, toText: true, departsAt: true } } } } },
  });
  const byId = new Map(found.map((p) => [p.id, p]));
  const out: { rows: SessionRow[]; digest: string }[] = [];
  for (const v of visitsFrom(found)) {
    const rows: SessionRow[] = [];
    let digest = "";
    for (const id of v.ids) {
      const p = byId.get(id)!;
      const date = istDateKey(p.startsAt);
      // The form takes so many days at once; a longer one is changed from its nearest days on.
      if (date < today || (rows.length > 0 && date > addDaysKey(rows[0].date, MAX_DELHI_DAYS - 1))) continue;
      const began = p.startsAt <= now || p.status !== "planned" || p.overAt !== null || !!p.trip?.departedAt || !!p.trip?.arrivedAt;
      digest += `${p.id}:${p.version}:${began ? 1 : 0};`;
      const twin = rows.at(-1)?.date === date ? rows.at(-1)! : null;
      // Two on one day are two programmes of their own: each is changed by itself.
      if (twin) twin.began = true;
      else rows.push({ id: p.id, date, start: hm(p.startsAt), end: hm(p.endsAt), quiet: p.quiet, began, ticket: !!p.trip?.legs.length, title: p.title, placeId: p.placeId, startsAt: p.startsAt, reachAt: p.reachAt, tickets: p.trip?.legs ?? [] });
    }
    if (rows.length) out.push({ rows, digest });
  }
  return out;
}

/** What the pages need of them. */
export async function sessionViews(db: Db, kind: string | null, now = new Date()): Promise<SessionView[]> {
  if (!kind) return [];
  return (await sessionRows(db, kind, now)).map(({ rows, digest }) => ({ digest, days: rows.map(({ id, date, start, end, quiet, began, ticket }) => ({ id, date, start, end, quiet, began, ticket })) }));
}

export const ticketsSaid = (t: Dictionary, r: SessionRow): string[] => ticketLines(r.tickets, t);

/** One day of sitting on the schedule; one that was called off that day comes back instead of standing beside it. */
export async function putSitting(tx: Tx, user: CurrentUser, d: { kind: string; title: string; quiet: boolean; placeId: string | null; date: string; start: string; end: string }): Promise<string> {
  const [startsAt, endsAt] = [parseISTDateTime(`${d.date}T${d.start}`)!, parseISTDateTime(`${d.date}T${d.end}`)!];
  const { start, end } = istDayRange(d.date);
  const off = await tx.programme.findFirst({ where: { kind: d.kind, status: "cancelled", OR: SITTING.OR, startsAt: { gte: start, lt: end } }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true } });
  if (off) {
    // Moved or changed by somebody at this moment: not written over (the whole save is tried again).
    const [held] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${off.id}::uuid AND "status" = 'cancelled' AND "startsAt" >= ${start} AND "startsAt" < ${end} FOR UPDATE SKIP LOCKED`;
    if (!held) throw new Error("A cancelled day of the session changed meanwhile");
    await tx.programme.update({ where: { id: off.id }, data: { status: "planned", statusAt: new Date(), statusById: user.id, startsAt, endsAt, reachAt: null, overAt: null, overVia: null, endSaid: false, quiet: d.quiet, version: { increment: 1 }, updatedById: user.id } });
    await audit(tx, actorOf(user), "app", { action: "programme.status", entityType: "programme", entityId: off.id, summary: `${off.title}: cancelled → planned, ${d.date} ${d.start} to ${d.end}`, before: { status: "cancelled" }, after: { status: "planned", start: d.start, until: d.end } });
    return off.id;
  }
  const p = await tx.programme.create({ data: { kind: d.kind, quiet: d.quiet, title: d.title, startsAt, endsAt, placeId: d.placeId, createdById: user.id, updatedById: user.id }, select: { id: true } });
  await inheritCrew(tx, user, { id: p.id, title: d.title, kind: d.kind, startsAt });
  await audit(tx, actorOf(user), "app", { action: "programme.create", entityType: "programme", entityId: p.id, summary: `Programme added: ${d.title}, ${d.date} ${d.start} to ${d.end}${d.quiet ? ", no messages to the member meanwhile" : ""}`, after: { kind: d.kind, title: d.title, date: d.date, start: d.start, until: d.end, ...(d.quiet ? { quiet: "on" } : {}) } });
  return p.id;
}

/** "By car" was said for the way there and back: it still counts when the first or last day is another one now. */
export async function moveWays(tx: Tx, userId: string, was: { first: string; last: string }, now: { first: string; last: string }): Promise<void> {
  for (const [way, a, b] of [["out", was.first, now.first], ["back", was.last, now.last]] as const) {
    if (a === b) continue;
    const said = await tx.visitNote.findUnique({ where: { key: wayKey(way, a) } });
    if (said?.answer === "car") await tx.visitNote.createMany({ data: [{ key: wayKey(way, b), answer: "car", byId: userId }], skipDuplicates: true });
  }
}

