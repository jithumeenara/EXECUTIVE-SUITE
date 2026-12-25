import "server-only";
import { prisma } from "@/lib/db";
import { isStayKind, nightBefore, type BaseKind, type StayKind } from "@/lib/stay-rules";

// The member's home and office, and where they sleep a night (DECISIONS 28). The first trip of a day
// starts where the night before was spent, unless the trip itself names a starting place.

const place = { select: { id: true, name: true, latitude: true, longitude: true } } as const;
type PlaceRow = { id: string; name: string; latitude: number | null; longitude: number | null };

export interface Bases {
  home: PlaceRow | null;
  office: PlaceRow | null;
  usual: BaseKind;
  /** The version the form showed (updatedAt of the member row). */
  version: string;
}

export async function getBases(): Promise<Bases | null> {
  const m = await prisma.member.findUnique({ where: { id: 1 }, select: { homePlace: place, officePlace: place, dayStart: true, updatedAt: true } });
  return m ? { home: m.homePlace, office: m.officePlace, usual: m.dayStart === "office" ? "office" : "home", version: m.updatedAt.toISOString() } : null;
}

export interface StayView {
  night: string;
  kind: StayKind;
  /** The name of the place: of the room, or of home or office when it is filled in. */
  name: string | null;
  place: PlaceRow | null;
  note: string | null;
  /** Nobody said anything about this night: it is as usual. */
  usual: boolean;
  /** Home or office is not filled in yet, or the place has no position: no km can be worked out. */
  noPosition: boolean;
  /** The version the form showed; "" without a row. */
  version: string;
}

/** Where the night `night` is spent; null before the member is filled in. */
export async function stayOf(night: string): Promise<StayView | null> {
  const [bases, row] = await Promise.all([getBases(), prisma.nightStay.findUnique({ where: { night: new Date(`${night}T00:00:00Z`) }, include: { place } })]);
  if (!bases) return null;
  const kind: StayKind = row && isStayKind(row.kind) ? row.kind : bases.usual;
  const at = kind === "away" ? (row?.place ?? null) : bases[kind];
  return { night, kind, name: at?.name ?? null, place: at, note: row?.note ?? null, usual: !row, noPosition: at === null || at.latitude === null || at.longitude === null, version: row?.updatedAt.toISOString() ?? "" };
}

/** Where the day `day` starts, or null when that place is not known. */
export async function startOf(day: string): Promise<{ kind: StayKind; place: PlaceRow } | null> {
  const s = await stayOf(nightBefore(day));
  return s?.place ? { kind: s.kind, place: s.place } : null;
}

/** What the browser needs of a stay: never the position, and of home or office not the name (it may be the address). */
export const stayProps = (s: StayView) => ({ night: s.night, kind: s.kind, name: s.kind === "away" ? s.name : null, note: s.note, noPosition: s.noPosition, version: s.version });
