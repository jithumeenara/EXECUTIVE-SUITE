import "server-only";
import { prisma } from "@/lib/db";
import { showsDelhi } from "@/lib/term";
import { addDaysKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { sittingDays } from "@/server/parliament";
import { nightFrom } from "@/lib/journey-rules";
import { stationOf } from "@/lib/stations";
import { baseRegion, LEG_ON, legState, programmeRegion } from "@/server/where";
import { isBaseKind, isStayKind, nightBefore, type BaseKind, type StartKind, type StayKind } from "@/lib/stay-rules";

// The member's homes and offices (one or more of each, DECISIONS 47), and where they sleep a night
// (DECISIONS 28). The first trip of a day starts where the night before was spent, unless the trip
// itself names a starting place.

const place = { select: { id: true, name: true, latitude: true, longitude: true } } as const;
type PlaceRow = { id: string; name: string; latitude: number | null; longitude: number | null };

export interface Base {
  id: string;
  kind: BaseKind;
  /** The name the office gave it, such as "Delhi flat"; "" = just Home or Office. */
  label: string;
  place: PlaceRow;
  /** Taken off the list; old nights and trips still say its name. */
  ended: boolean;
  version: string;
}

export interface Bases {
  /** Those on the list: homes, then offices, the oldest first. */
  list: Base[];
  /** With those taken off the list. */
  all: Base[];
  /** Where a day usually starts; the base is null while it is not filled in. */
  usual: { kind: BaseKind; base: Base | null };
}

export async function getBases(): Promise<Bases | null> {
  const [m, rows] = await Promise.all([
    prisma.member.findUnique({ where: { id: 1 }, select: { startBaseId: true, dayStart: true } }),
    prisma.memberBase.findMany({ select: { id: true, kind: true, label: true, endedAt: true, updatedAt: true, place }, orderBy: [{ kind: "asc" }, { createdAt: "asc" }, { id: "asc" }] }),
  ]);
  if (!m) return null;
  const all = rows.flatMap((r) => (isBaseKind(r.kind) ? [{ id: r.id, kind: r.kind, label: r.label, place: r.place, ended: r.endedAt !== null, version: r.updatedAt.toISOString() }] : []));
  const list = all.filter((b) => !b.ended);
  const start = list.find((b) => b.id === m.startBaseId) ?? null;
  const kind: BaseKind = start?.kind ?? (m.dayStart === "office" ? "office" : "home");
  return { list, all, usual: { kind, base: start ?? list.find((b) => b.kind === kind) ?? null } };
}

/** The home or office of a night: the one noted, else the first of that kind. */
const baseOf = (bases: Bases, kind: BaseKind, id: string | null) => (id ? bases.all.find((b) => b.id === id) : undefined) ?? bases.list.find((b) => b.kind === kind) ?? null;

/** The home in Delhi, else the office there; never for a member of the assembly. */
async function delhiBase(bases: Bases): Promise<Base | null> {
  const member = await getMember();
  if (!member || !showsDelhi(member.post)) return null;
  return bases.list.find((b) => baseRegion({ label: b.label, place: { ...b.place, address: null } })?.state === "DL") ?? null;
}

export interface StayView {
  night: string;
  kind: StayKind;
  /** The name of the room, or the one given to that home or office; null = just that word. */
  name: string | null;
  base: Base | null;
  place: PlaceRow | null;
  note: string | null;
  /** Nobody said anything about this night: it is as usual, or as the tickets say. */
  usual: boolean;
  /** In a train or plane that night. */
  onTheWay: boolean;
  /** Home or office is not filled in yet, or the place has no position: no km can be worked out. */
  noPosition: boolean;
  /** The version the form showed; "" without a row. */
  version: string;
  bases: Bases;
}

/**
 * What the tickets say about a night (update 7): on the way, or in the state of the last landing.
 * `later`: a ticket to Delhi that lands only after that night, so they are not there yet.
 */
async function ticketNight(night: string) {
  const start = new Date(`${night}T18:00:00+05:30`);
  const end = new Date(`${addDaysKey(night, 1)}T04:00:00+05:30`);
  const spot = { select: { name: true, address: true, latitude: true, longitude: true } } as const;
  const rows = await prisma.tripLeg.findMany({
    where: { ...LEG_ON, mode: { in: ["flight", "train"] }, departsAt: { gte: new Date(end.getTime() - 40 * 86_400_000), lt: new Date(end.getTime() + 24 * 3_600_000) } },
    select: { mode: true, fromText: true, toText: true, departsAt: true, arrivesAt: true, toPlace: { select: { id: true, name: true, latitude: true, longitude: true } } },
    orderBy: { arrivesAt: "asc" },
  });
  if (!rows.length) return null;
  const legs = rows.map((l) => ({ ...l, to: legState(l) }));
  const last = legs.findLast((l) => l.arrivesAt < end);
  const p = last
    ? await prisma.programme.findFirst({ where: { kind: { not: "private" }, status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }], startsAt: { gt: last.arrivesAt, lt: end } }, orderBy: { startsAt: "desc" }, select: { kind: true, startsAt: true, place: spot } })
    : null;
  const found = nightFrom(legs, start, end, p ? { at: p.startsAt, state: programmeRegion(p)?.state ?? null } : null);
  const way = found?.on === "way" ? legs.findLast((l) => l.departsAt < end && l.arrivesAt >= end) : null;
  const station = way && !way.toPlace ? stationOf(way.toText, way.mode)?.at : null;
  return {
    found,
    // The next morning starts from the station they arrive at.
    arrival: way ? { id: way.toPlace?.id ?? "", name: way.toText, latitude: way.toPlace?.latitude ?? station?.latitude ?? null, longitude: way.toPlace?.longitude ?? station?.longitude ?? null } : null,
    later: legs.some((l) => l.arrivesAt >= end && l.to === "DL"),
  };
}

const stateOfBase = (b: Base | null) => (b ? (baseRegion({ label: b.label, place: { ...b.place, address: null } })?.state ?? null) : null);

/** Where the night `night` is spent; null before the member is filled in. */
export async function stayOf(night: string): Promise<StayView | null> {
  const [bases, sitting, row] = await Promise.all([getBases(), sittingDays(prisma, addDaysKey(night, 1)), prisma.nightStay.findUnique({ where: { night: new Date(`${night}T00:00:00Z`) }, include: { place } })]);
  if (!bases) return null;
  const ticket = row ? null : await ticketNight(night);
  const said = ticket?.found ?? null;
  // The night before a Parliament day is spent in Delhi, unless somebody or a ticket says otherwise.
  const there = !row && !said && !ticket?.later && sitting.size ? await delhiBase(bases) : null;
  let usual: { kind: StayKind; base: Base | null } = there ? { kind: there.kind, base: there } : bases.usual;
  if (said?.on === "state" && stateOfBase(usual.base) !== said.state && (said.state !== "KL" || stateOfBase(usual.base) !== null)) {
    const own = bases.list.find((b) => stateOfBase(b) === said.state) ?? null;
    usual = own ? { kind: own.kind, base: own } : { kind: "away", base: null };
  }
  if (said?.on === "way") return { night, kind: "away", name: null, base: null, place: ticket!.arrival, note: null, usual: true, onTheWay: true, noPosition: ticket!.arrival?.latitude == null, version: "", bases };
  const kind: StayKind = row && isStayKind(row.kind) ? row.kind : usual.kind;
  if (kind === "private") return { night, kind, name: null, base: null, place: null, note: null, usual: false, onTheWay: false, noPosition: false, version: row?.updatedAt.toISOString() ?? "", bases };
  const base = kind === "away" ? null : row ? baseOf(bases, kind, row.baseId) : usual.base;
  const at = kind === "away" ? (row?.place ?? null) : (base?.place ?? null);
  return { night, kind, name: kind === "away" ? (at?.name ?? null) : base?.label || null, base, place: at, note: row?.note ?? null, usual: !row, onTheWay: false, noPosition: at === null || at.latitude === null || at.longitude === null, version: row?.updatedAt.toISOString() ?? "", bases };
}

/** Where the day `day` starts, or null when that place is not known or private. */
export async function startOf(day: string): Promise<{ kind: StartKind; name: string | null; base: Base | null; place: PlaceRow } | null> {
  const s = await stayOf(nightBefore(day));
  return s?.place && s.kind !== "private" ? { kind: s.kind, name: s.name, base: s.base, place: s.place } : null;
}

/** What the browser needs of a stay: never the position, and of a home or office only the name the office gave it, not the address. */
export const stayProps = (s: StayView) => ({
  night: s.night,
  kind: s.kind,
  name: s.name,
  value: s.base?.id ?? s.kind,
  note: s.note,
  noPosition: s.noPosition,
  onTheWay: s.onTheWay ? (s.place?.name ?? "") : null,
  version: s.version,
  choices: [
    ...(["home", "office"] as const).flatMap((kind) => {
      const mine = s.bases.list.filter((b) => b.kind === kind);
      return mine.length ? mine.map((b) => ({ value: b.id, kind, label: b.label })) : [{ value: kind as string, kind, label: "" }];
    }),
    // One taken off the list since, still noted for this night.
    ...(s.base?.ended ? [{ value: s.base.id, kind: s.base.kind, label: s.base.label }] : []),
  ],
});
