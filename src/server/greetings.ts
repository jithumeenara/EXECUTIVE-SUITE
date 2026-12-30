import "server-only";
import type { Due, Facts } from "@/lib/alert-due";
import { prisma } from "@/lib/db";
import type { Delay, DelayStop } from "@/lib/delay";
import { arrivedGreet, GREET_FOR_MIN, greetTime, leftGreet, mergesLate, tappedAt, variantOf, type Greet } from "@/lib/greeting";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { membersAmong } from "@/server/member-people";
import { tripView, type TripView } from "@/server/trips";

// The word after "arrived" and "left" (owner, 27 Dec 2026): the rules are in src/lib/greeting.ts. Where the
// same mark makes "running late", the two become one message (src/server/delays.ts).

export interface GreetRow {
  id: string;
  title: string;
  kind: string;
  /** A sitting of the house: nothing of this is said then. */
  quiet: boolean;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  trip: { departedAt: Date | null; arrivedAt: Date | null } | null;
}

export interface Today {
  rows: readonly GreetRow[];
  stops: readonly DelayStop[];
  delays: ReadonlyMap<string, Delay>;
  views: ReadonlyMap<string, TripView | null>;
}

type Step = "left" | "arrived";
/** "wait": it will be said in a moment; a running late message for this mark waits for it. */
export interface Greeting {
  step: Step;
  row: GreetRow;
  greet: Greet;
  facts: Facts;
  wait: boolean;
  until: Date;
  key: string;
}

/** Keyed by "<step>:<programme>": the word each mark of today has earned. */
export async function greetingsOf({ rows, stops, delays, views }: Today, now: Date): Promise<Map<string, Greeting>> {
  const out = new Map<string, Greeting>();
  const marked = rows.filter((r) => r.kind !== "private" && !r.quiet && (r.trip?.departedAt || r.trip?.arrivedAt));
  if (!marked.length) return out;
  const [history, member] = await Promise.all([
    prisma.auditLog.findMany({ where: { entityType: "programme", entityId: { in: marked.map((r) => r.id) }, action: { in: ["trip.left", "trip.arrived", "trip.times"] } }, select: { entityId: true, action: true, after: true, createdAt: true } }),
    getMember(),
  ]);
  const stopOf = new Map(stops.map((s) => [s.id, s]));
  const inOrder = [...rows].sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime());
  for (const r of marked) {
    // Once they are there, "left" says nothing any more.
    const step: Step = r.trip!.arrivedAt ? "arrived" : "left";
    const mark = (r.trip!.arrivedAt ?? r.trip!.departedAt)!;
    const tapped = tappedAt(history, r.id, step, mark);
    const when = tapped ? greetTime(tapped, mark, now) : "old";
    const stop = stopOf.get(r.id);
    if (when === "old" || !stop) continue;
    const due = dueAt(r);
    let greet: Greet | null = null;
    if (step === "arrived") {
      const length = r.endsAt.getTime() - r.startsAt.getTime();
      const plannedEnd = new Date(stop.fixedEnd ? Math.max(r.endsAt.getTime(), mark.getTime()) : Math.max(mark.getTime(), r.startsAt.getTime()) + length);
      // The next one of the day. A private one is never spoken of; one already left for needs no time to leave.
      const next = inOrder.find((x) => x.id !== r.id && dueAt(x) > due && istDateKey(x.startsAt) === istDateKey(r.startsAt));
      const open = next && next.kind !== "private" && !next.trip?.departedAt && !next.trip?.arrivedAt ? next : null;
      const view = open ? (views.get(open.id) ?? (await tripView(open.id, now))) : null;
      // By a flight or train: its own times, not a time to leave from here.
      const nextLeave = view && !view.far && !view.legs.length && !view.fromPrivate ? view.leaveBy : null;
      const delayed = !!open && delays.get(open.id)?.cause.stopId === r.id;
      greet = arrivedGreet({ due, arrivedAt: mark, plannedEnd, nextLeave, delayed });
      // A private one after it, and later ones late: "no matter" would not be true.
      if (greet && !mergesLate(greet.c) && greet.c !== "early" && [...delays.values()].some((d) => d.cause.stopId === r.id && d.cause.mark === "arrived")) greet = null;
    } else {
      const view = views.get(r.id);
      // After a private one the time to leave would tell where that was.
      if (view && !view.fromPrivate && !view.far && !stop.landing) greet = leftGreet({ due, leftAt: mark, leaveBy: view.leaveBy, minutes: stop.minutes === null ? null : stop.minutes + (stop.taken ?? 0) });
    }
    if (!greet) continue;
    const trip = await prisma.trip.findUnique({ where: { programmeId: r.id }, select: { driverId: true, people: { select: { personId: true } } } });
    const onIt = [...new Set([...(trip?.people.map((p) => p.personId) ?? []), ...(trip?.driverId ? [trip.driverId] : [])])];
    const isMember = await membersAmong(prisma, onIt);
    const along = await prisma.person.findMany({ where: { id: { in: onIt.filter((x) => !isMember.has(x)) } }, select: { id: true, userId: true } });
    out.set(`${step}:${r.id}`, {
      step,
      row: r,
      greet,
      facts: {
        gc: greet.c,
        gn: greet.n,
        gat: greet.at?.toISOString() ?? null,
        gv: variantOf(`${r.id}:${greet.c}`),
        gh: member?.honorific ?? "sir",
        gw: r.title,
        gwith: along.flatMap((p) => [p.id, ...(p.userId ? [p.userId] : [])]).join(","),
      },
      wait: when === "wait",
      until: new Date(tapped!.getTime() + GREET_FOR_MIN * 60_000),
      key: `greeting:${step}:${r.id}:${due.toISOString().slice(0, 16)}`,
    });
  }
  return out;
}

export const greetingDue = (g: Greeting, now: Date): Due => ({ key: g.key, kind: "greeting", programmeId: g.row.id, facts: { programmeId: g.row.id, ...g.facts }, sendFrom: now, expiresAt: g.until, fresh: true });

/** The office leader, when there is one in use. */
export const officeLeader = (db: Pick<typeof prisma, "person"> = prisma) => db.person.findFirst({ where: { officeLeader: true, active: true, deletedAt: null }, select: { id: true, userId: true } });
