import "server-only";
import { prisma } from "@/lib/db";
import { isSitting } from "@/lib/kinds";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey, istDayRange, parseISTDateTime } from "@/lib/time";
import { longestFree, LUNCH } from "@/lib/trip-break";
import type { Way } from "@/server/day-ways";

// No time to eat on that day (UPDATE9, C): one quiet line on the day's page, ahead of time only.

const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
/** They eat there, or nothing is said about it. */
const FED = ["wedding", "function", "private"];

export async function noLunch(day: string, ways: ReadonlyMap<string, Way>, now: Date): Promise<boolean> {
  const [from, to] = [parseISTDateTime(`${day}T${LUNCH.from}`), parseISTDateTime(`${day}T${LUNCH.to}`)];
  if (!from || !to || day < istDateKey(now) || now >= from) return false;
  const { start, end } = istDayRange(day);
  const [rows, legs] = await Promise.all([
    prisma.programme.findMany({ where: { ...LIVE, startsAt: { gte: start, lt: end } }, select: { id: true, kind: true, startsAt: true, reachAt: true, endsAt: true, trip: { select: { breakKind: true } } }, orderBy: { startsAt: "asc" } }),
    prisma.tripLeg.count({ where: { cancelledAt: null, departsAt: { lt: end }, arrivesAt: { gt: start } } }),
  ]);
  if (legs || rows.some((r) => r.trip?.breakKind === "meal")) return false;
  const busy: [number, number][] = [];
  for (const [i, r] of rows.entries()) {
    const road = ways.get(r.id)?.minutes ?? null;
    const near = r.endsAt > from && dueAt(r).getTime() - (road ?? 0) * 60_000 < to.getTime();
    if (!near) continue;
    if (FED.includes(r.kind) || isSitting(r.kind)) return false;
    // A road nobody knows could be the free time itself.
    if (road === null && i > 0) return false;
    busy.push([dueAt(r).getTime() - (road ?? 0) * 60_000, r.endsAt.getTime()]);
  }
  return busy.length > 0 && longestFree(from.getTime(), to.getTime(), busy) < LUNCH.min;
}
