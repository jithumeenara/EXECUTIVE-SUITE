import "server-only";
import { CAR, carView } from "@/lib/car-words";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { dueAt, goneAt } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import { withNow, type Standing } from "@/lib/with-now";
import { membersAmong } from "@/server/member-people";

// The last row of the dashboard: driver, car and people who are with the member now. The one trip they are on;
// a private programme says nothing. One of last night that still goes on counts too.

const LIVE = { kind: { not: "private" }, status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const NIGHT_MS = 12 * 3_600_000;

export interface WithThem {
  programmeId: string;
  title: string;
  as: Standing;
  driver: { name: string; phone: string | null } | null;
  car: string | null;
  people: { id: string; name: string; phone: string | null }[];
}

export async function withThemNow(now: Date): Promise<WithThem | null> {
  const { start, end } = istDayRange(istDateKey(now));
  const who = { select: { name: true, phoneSealed: true } } as const;
  const rows = await prisma.programme.findMany({
    where: { ...LIVE, startsAt: { gte: new Date(Math.min(start.getTime(), now.getTime() - NIGHT_MS)), lt: end } },
    orderBy: { startsAt: "asc" },
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, overAt: true, placeId: true, trip: { select: { ...CAR, driver: who, departedAt: true, arrivedAt: true, people: { orderBy: { createdAt: "asc" }, select: { personId: true, person: who } } } } },
  });
  const at = withNow(rows.map((r) => ({ id: r.id, due: dueAt(r), startsAt: r.startsAt, endsAt: r.endsAt, overAt: r.overAt ?? goneAt(r, rows), departedAt: r.trip?.departedAt ?? null, arrivedAt: r.trip?.arrivedAt ?? null })), now);
  const p = at && rows.find((r) => r.id === at.id);
  if (!p) return null;
  const phone = (x: { phoneSealed: string | null }) => openField(x.phoneSealed, FIELD.personPhone);
  const view = carView(p.trip, p.id);
  // Which car: the one on the road there, or the one that waits at the other end once they are there.
  const car = at.as === "way" || !view.there ? view : view.there;
  const ours = p.trip?.driver && p.trip.driver.name === car.driver ? p.trip.driver : null;
  const self = await membersAmong(prisma, p.trip?.people.map((x) => x.personId) ?? []);
  return {
    programmeId: p.id,
    title: p.title,
    as: at.as,
    driver: car.driver ? { name: car.driver, phone: ours && phone(ours) } : null,
    car: car.car,
    people: (p.trip?.people ?? []).filter((x) => !self.has(x.personId) && x.person.name !== car.driver).map((x) => ({ id: x.personId, name: x.person.name, phone: phone(x.person) })),
  };
}
