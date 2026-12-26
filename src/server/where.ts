import "server-only";
import { cache } from "react";
import type { Where } from "@/components/where-now";
import type { Locale } from "@/i18n/locale";
import { prisma } from "@/lib/db";
import { ASSEMBLY, PARLIAMENT, SITTING_KINDS } from "@/lib/kinds";
import { dueAt } from "@/lib/programme-rules";
import { hasPosition } from "@/lib/on-the-way";
import { STATE_CODES, stateName, type StateCode } from "@/lib/state-names";
import { FIELD, openField } from "@/lib/field-crypto";
import { dayStatesOf, type DayState, type SeenAt } from "@/lib/day-states";
import { showsDelhi } from "@/lib/term";
import { clockWords, dmy } from "@/i18n/format";
import { addDaysKey, istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import { haversineKm } from "@/lib/travel-estimate";
import { KNOWN_HOURS, pickWhere, stateOfStop, type Maybe, type Sighting } from "@/lib/where-now";
import { regionOf } from "@/lib/where-region";
import { getMember } from "@/server/member";
import { sittingDays } from "@/server/parliament";

// "Where now" from what was marked, never live location: programmes attended or on now, trips left
// and arrived, flights landed, a Delhi day marked by hand, and what somebody said with one tap.
// Private programmes are never used: the icon would tell where they are.

const PLACE = { select: { name: true, address: true, latitude: true, longitude: true } } as const;
type PlaceRow = { name: string; address: string | null; latitude: number | null; longitude: number | null };

/** The state of a place, or null when neither its position nor its words say it. */
export const placeRegion = (p: PlaceRow) => {
  const r = regionOf(p);
  if (r) return r;
  const state = stateOfStop(p.name);
  return state ? { state, parliament: false } : null;
};

/** Where a programme is: one of the type Parliament is there, whatever its place says. */
const programmeRegion = (p: { kind: string; place: PlaceRow | null }) => (p.kind === PARLIAMENT ? { state: "DL" as const, parliament: true } : p.kind === ASSEMBLY ? { state: "KL" as const, parliament: false } : p.place ? placeRegion(p.place) : null);

/** The state of a home or office: its address, else the name the office gave it ("Delhi flat"). */
export const baseRegion = (b: { label: string; place: PlaceRow }) => placeRegion(b.place) ?? placeRegion({ name: b.label, address: null, latitude: null, longitude: null });

const LIVE = { kind: { not: "private" }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const NEAR_KM = 15;
const NEAR_MAX = 3;

async function sightings(now: Date, delhi: boolean): Promise<{ seen: Sighting[]; maybes: Maybe[] }> {
  const since = new Date(now.getTime() - 2 * KNOWN_HOURS * 3_600_000);
  const today = istDateKey(now);
  const [programmes, lastSeen, mark, day] = await Promise.all([
    prisma.programme.findMany({
      where: { ...LIVE, status: { in: ["planned", "attended"] }, startsAt: { lte: new Date(now.getTime() + 4 * 86_400_000) }, endsAt: { gte: since } },
      select: { kind: true, status: true, statusAt: true, startsAt: true, reachAt: true, endsAt: true, place: PLACE, trip: { select: { departedAt: true, arrivedAt: true, legs: { select: { toText: true, arrivesAt: true } } } } },
      orderBy: { startsAt: "asc" },
      take: 300,
    }),
    // For "last known", however long ago.
    prisma.programme.findFirst({ where: { ...LIVE, status: "attended", place: { isNot: null }, endsAt: { lt: since } }, select: { kind: true, endsAt: true, place: PLACE }, orderBy: { endsAt: "desc" } }),
    prisma.whereMark.findFirst({ orderBy: [{ at: "desc" }, { id: "desc" }] }),
    delhi ? sittingDays(prisma, today) : null,
  ]);
  const seen: Sighting[] = [];
  const maybes: Maybe[] = [];
  const at = (when: Date, p: { kind: string; place: PlaceRow | null }) => seen.push({ at: when, region: programmeRegion(p), place: p.place?.name ?? "", latitude: p.place?.latitude ?? null, longitude: p.place?.longitude ?? null });
  if (lastSeen) at(lastSeen.endsAt, lastSeen);
  if (day?.size) seen.push({ at: istDayRange(today).start, region: { state: "DL", parliament: false }, place: "", byHand: true });
  for (const p of programmes) {
    const t = p.trip;
    if (t?.departedAt) {
      for (const l of t.legs) if (l.arrivesAt <= now && l.arrivesAt >= t.departedAt) { const state = stateOfStop(l.toText); seen.push({ at: l.arrivesAt, region: state ? { state, parliament: false } : null, place: l.toText }); }
      if (!t.arrivedAt) maybes.push({ at: t.departedAt, to: programmeRegion(p)?.state ?? null });
    }
    if (!p.place && !SITTING_KINDS.includes(p.kind)) continue;
    if (t?.arrivedAt) at(t.arrivedAt, p);
    if (p.status === "attended") at(p.statusAt && p.statusAt < p.endsAt ? p.statusAt : p.endsAt, p);
    else if (dueAt(p) <= now && now < p.endsAt) at(dueAt(p), p);
    // Over and nobody marked it: they may be there now, so an older place is no longer sure.
    else if (p.endsAt <= now) {
      const to = programmeRegion(p)?.state;
      if (to) maybes.push({ at: p.startsAt, to });
    }
  }
  if (mark && (STATE_CODES as readonly string[]).includes(mark.state)) seen.push({ at: mark.at, region: { state: mark.state as StateCode, parliament: mark.parliament }, place: "", byHand: true });
  return { seen: seen.filter((s) => !Number.isNaN(s.at.getTime())), maybes };
}

/** Up to three of the office's unfinished works close to that place. */
async function worksNear(p: Sighting) {
  if (!hasPosition(p)) return [];
  const lat = NEAR_KM / 111;
  const lng = lat / Math.cos((p.latitude * Math.PI) / 180);
  const rows = await prisma.work.findMany({
    where: { removedAt: null, category: { fund: { active: true } }, latitude: { gte: p.latitude - lat, lte: p.latitude + lat }, longitude: { gte: p.longitude - lng, lte: p.longitude + lng }, },
    select: { id: true, name: true, latitude: true, longitude: true, moves: { orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], take: 1, select: { stage: { select: { mark: true } } } } },
    // Newest first, and enough for every work of a constituency.
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  return rows
    .filter((w) => w.moves[0]?.stage.mark !== "finished" && w.moves[0]?.stage.mark !== "billPassed")
    .map((w) => ({ id: w.id, name: w.name, km: Math.round(haversineKm(p, { latitude: w.latitude!, longitude: w.longitude! })) }))
    .filter((w) => w.km <= NEAR_KM)
    .sort((a, b) => a.km - b.km || a.name.localeCompare(b.name))
    .slice(0, NEAR_MAX);
}

/** What the icon shows; null before the member is filled in. Asked once for each page. */
export const whereNow = cache(async (locale: Locale): Promise<Where | null> => {
  const member = await getMember();
  if (!member) return null;
  const now = new Date();
  const delhi = showsDelhi(member.post);
  const [{ seen, maybes }, next] = await Promise.all([
    sightings(now, delhi),
    prisma.programme.findFirst({ where: { ...LIVE, startsAt: { gt: now }, status: "planned" }, orderBy: { startsAt: "asc" }, select: { title: true } }),
  ]);
  const found = pickWhere(seen, maybes, now);
  const last = found.last;
  // For a member of the assembly not even the name of a Delhi place is shown.
  const hide = !delhi && !!last && (last.region?.state === "DL" || /delhi|ഡൽഹി|ദില്ലി|parliament|പാർലമെന്റ്/iu.test(last.place));
  const day = last ? istDateKey(last.at) : "";
  const time = last ? clockWords(toInputDateTime(last.at).slice(11, 16)) : "";
  const base = {
    place: hide ? "" : (last?.place ?? ""),
    when: !last || hide ? "" : day === istDateKey(now) ? time : `${dmy(day)}, ${time}`,
    next: next?.title,
    delhi,
    // For a member of the assembly Delhi is not in the list either.
    states: STATE_CODES.filter((c) => c !== "KL" && c !== "DL").map((code) => ({ code, name: stateName(code, locale) })).sort((a, b) => a.name.localeCompare(b.name, locale)),
  };
  if (!found.known) return { ...base, kind: "unknown", near: [] };
  const { state, parliament } = found.last.region;
  const near = await worksNear(found.last);
  if (state === "KL") return { ...base, kind: "kerala", near };
  if (state === "DL") return delhi ? { ...base, kind: parliament ? "parliament" : "delhi", near } : { ...base, kind: "outside", near };
  return { ...base, kind: "state", state: stateName(state, locale), code: state, near };
});

/** In which state each day (IST) of this range is spent, from the schedule. `said`: also what somebody said with one tap. Without Delhi for a member of the assembly. */
export async function dayStates(from: string, to: string, said = true): Promise<Map<string, DayState>> {
  const member = await getMember();
  if (!member) return new Map();
  const start = istDayRange(from).start;
  const end = istDayRange(to).end;
  const day = (k: string) => new Date(`${k}T00:00:00Z`);
  const [hand, programmes, legs, nights, marks] = await Promise.all([
    prisma.delhiDay.findMany({ where: { day: { gte: day(from), lte: day(to) } }, select: { day: true } }),
    prisma.programme.findMany({ where: { ...LIVE, status: { in: ["planned", "attended"] }, OR: undefined, AND: [{ OR: LIVE.OR }, { OR: [{ place: { isNot: null } }, { kind: { in: [...SITTING_KINDS] } }] }], startsAt: { lt: end }, endsAt: { gt: start } }, select: { kind: true, startsAt: true, endsAt: true, place: PLACE } }),
    prisma.tripLeg.findMany({ where: { arrivesAt: { gte: start, lt: end }, trip: { programme: { ...LIVE, status: { in: ["planned", "attended"] } } } }, select: { toText: true, arrivesAt: true } }),
    prisma.nightStay.findMany({ where: { night: { gte: day(from), lte: day(to) } }, select: { night: true, place: PLACE, base: { select: { label: true, place: PLACE } } } }),
    said ? prisma.whereMark.findMany({ where: { at: { gte: start, lt: end } }, orderBy: { at: "desc" }, take: 500, select: { state: true, parliament: true, at: true } }) : [],
  ]);
  const seen: SeenAt[] = [];
  const add = (k: string, at: Date, r: { state: StateCode; parliament: boolean } | null, assembly = false) => {
    if (r && k >= from && k <= to) seen.push({ day: k, at: at.getTime(), spot: r.parliament ? "PARL" : assembly ? "ASM" : r.state });
  };
  for (const p of programmes) {
    const r = programmeRegion(p);
    const last = istDateKey(new Date(Math.max(p.startsAt.getTime(), p.endsAt.getTime() - 1)));
    for (let d = istDateKey(p.startsAt) < from ? from : istDateKey(p.startsAt); d <= last && d <= to; d = addDaysKey(d, 1)) add(d, p.startsAt, r, p.kind === ASSEMBLY);
  }
  for (const l of legs) {
    const state = stateOfStop(l.toText);
    add(istDateKey(l.arrivesAt), l.arrivesAt, state && { state, parliament: false });
  }
  for (const n of nights) {
    const k = n.night.toISOString().slice(0, 10);
    const r = n.place ? placeRegion(n.place) : n.base ? baseRegion(n.base) : null;
    add(k, istDayRange(k).end, r && { state: r.state, parliament: false });
  }
  const heard = new Set<string>();
  // The last thing said on a day counts; an earlier one may have been a wrong tap.
  for (const m of marks) {
    const k = istDateKey(m.at);
    if (heard.has(k) || !(STATE_CODES as readonly string[]).includes(m.state)) continue;
    heard.add(k);
    add(k, m.at, { state: m.state as StateCode, parliament: m.parliament });
  }
  return dayStatesOf(seen, new Set(hand.map((h) => h.day.toISOString().slice(0, 10))), showsDelhi(member.post));
}

/**
 * Is that state on today's schedule? Kerala always is. Another state, Delhi or Parliament has to be
 * there: a programme, a train or flight, the stay of last night or of this one (owner, 26 Dec 2026).
 */
export async function isPlanned(state: StateCode, parliament: boolean, now = new Date()): Promise<boolean> {
  if (state === "KL") return true;
  const today = istDateKey(now);
  const days = await dayStates(today, today, false);
  const spots = days.get(today)?.spots ?? [];
  if (parliament) return spots.includes("PARL");
  if (spots.includes(state) || (state === "DL" && spots.includes("PARL"))) return true;
  const night = await prisma.nightStay.findUnique({ where: { night: new Date(`${addDaysKey(today, -1)}T00:00:00Z`) }, select: { place: PLACE, base: { select: { label: true, place: PLACE } } } });
  return (night?.place ? placeRegion(night.place) : night?.base ? baseRegion(night.base) : null)?.state === state;
}

/** Who answers the phone at the home or office in Delhi, for a day spent there; an office before a home. */
export async function delhiContact(): Promise<{ id: string; name: string; phone: string | null; label: string; kind: string } | null> {
  const people = await prisma.person.findMany({ where: { mainContact: true, active: true, deletedAt: null, base: { is: { endedAt: null } } }, select: { id: true, name: true, phoneSealed: true, base: { select: { kind: true, label: true, place: PLACE } } } });
  const there = people.filter((p) => baseRegion(p.base!)?.state === "DL").sort((a, b) => Number(a.base!.kind === "home") - Number(b.base!.kind === "home"))[0];
  return there ? { id: there.id, name: there.name, phone: openField(there.phoneSealed, FIELD.personPhone), label: there.base!.label, kind: there.base!.kind } : null;
}
