import "server-only";
import { groupPlaces, type MapPlace } from "@/lib/map-places";
import { prisma } from "@/lib/db";
import { istDateKey } from "@/lib/time";
import { browserKey, mapCallsLeft, mapsSwitchedOff } from "@/server/google-maps";

// What the map and its list show: attended and coming programmes, never a private, cancelled or
// not attended one, and the works of the funds that are on.

export async function mapPlaces(now: Date): Promise<MapPlace[]> {
  const [rows, programmes, works] = await Promise.all([
    prisma.place.findMany({ where: { removedAt: null, programmes: { some: { kind: { not: "private" } } } }, select: { id: true, name: true, latitude: true, longitude: true, updatedAt: true }, orderBy: { createdAt: "asc" }, take: 5000 }),
    prisma.programme.findMany({
      where: {
        placeId: { not: null },
        kind: { not: "private" },
        AND: [{ OR: [{ invitation: null }, { invitation: "accepted" }] }, { OR: [{ status: "attended" }, { status: "planned", endsAt: { gt: now } }] }],
      },
      select: { id: true, placeId: true, title: true, startsAt: true, kind: true, status: true, _count: { select: { files: true } } },
      orderBy: { startsAt: "desc" },
      take: 5000,
    }),
    prisma.work.findMany({ where: { removedAt: null, category: { fund: { active: true } } }, select: { id: true, name: true, place: true, latitude: true, longitude: true }, orderBy: { createdAt: "desc" }, take: 3000 }),
  ]);
  return groupPlaces(
    rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() })),
    programmes.map((p) => ({ id: p.id, placeId: p.placeId!, title: p.title, date: istDateKey(p.startsAt), kind: p.kind, status: p.status === "attended" ? ("done" as const) : ("next" as const), file: p._count.files > 0 })),
    works,
  );
}

/** Why the map cannot be opened now; null when it can. */
export async function mapProblem(): Promise<"noKey" | "off" | "limit" | null> {
  if (await mapsSwitchedOff()) return "off";
  if (!(await browserKey())) return "noKey";
  return (await mapCallsLeft("map")) ? null : "limit";
}
