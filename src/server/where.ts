import "server-only";
import { cache } from "react";
import type { Where } from "@/components/where-now";
import type { Locale } from "@/i18n/locale";
import { prisma } from "@/lib/db";
import { dueAt } from "@/lib/programme-rules";
import { hasPosition } from "@/lib/on-the-way";
import { STATE_CODES, stateName, type StateCode } from "@/lib/state-names";
import { showsDelhi } from "@/lib/term";
import { clockWords, dmy } from "@/i18n/format";
import { dictionaryFor } from "@/i18n/server";
import { addDaysKey, istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import { haversineKm } from "@/lib/travel-estimate";
import { KNOWN_HOURS, pickWhere, stateOfStop, type Maybe, type Sighting } from "@/lib/where-now";
import { regionOf } from "@/lib/where-region";
import { getMember } from "@/server/member";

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

const LIVE = { kind: { not: "private" }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const NEAR_KM = 15;
const NEAR_MAX = 3;

async function sightings(now: Date, delhi: boolean): Promise<{ seen: Sighting[]; maybes: Maybe[] }> {
  const since = new Date(now.getTime() - 2 * KNOWN_HOURS * 3_600_000);
  const today = istDateKey(now);
  const [programmes, lastSeen, mark, day] = await Promise.all([
    prisma.programme.findMany({
      where: { ...LIVE, status: { in: ["planned", "attended"] }, startsAt: { lte: new Date(now.getTime() + 4 * 86_400_000) }, endsAt: { gte: since } },
      select: { status: true, statusAt: true, startsAt: true, reachAt: true, endsAt: true, place: PLACE, trip: { select: { departedAt: true, arrivedAt: true, legs: { select: { toText: true, arrivesAt: true } } } } },
      orderBy: { startsAt: "asc" },
      take: 300,
    }),
    // For "last known", however long ago.
    prisma.programme.findFirst({ where: { ...LIVE, status: "attended", place: { isNot: null }, endsAt: { lt: since } }, select: { endsAt: true, place: PLACE }, orderBy: { endsAt: "desc" } }),
    prisma.whereMark.findFirst({ orderBy: [{ at: "desc" }, { id: "desc" }] }),
    delhi ? prisma.delhiDay.findUnique({ where: { day: new Date(`${today}T00:00:00Z`) } }) : null,
  ]);
  const seen: Sighting[] = [];
  const maybes: Maybe[] = [];
  const at = (when: Date, p: PlaceRow) => seen.push({ at: when, region: placeRegion(p), place: p.name, latitude: p.latitude, longitude: p.longitude });
  if (lastSeen?.place) at(lastSeen.endsAt, lastSeen.place);
  if (day) seen.push({ at: istDayRange(today).start, region: { state: "DL", parliament: false }, place: "", byHand: true });
  for (const p of programmes) {
    const t = p.trip;
    if (t?.departedAt) {
      for (const l of t.legs) if (l.arrivesAt <= now && l.arrivesAt >= t.departedAt) { const state = stateOfStop(l.toText); seen.push({ at: l.arrivesAt, region: state ? { state, parliament: false } : null, place: l.toText }); }
      if (!t.arrivedAt) maybes.push({ at: t.departedAt, to: p.place ? (placeRegion(p.place)?.state ?? null) : null });
    }
    if (!p.place) continue;
    if (t?.arrivedAt) at(t.arrivedAt, p.place);
    if (p.status === "attended") at(p.statusAt && p.statusAt < p.endsAt ? p.statusAt : p.endsAt, p.place);
    else if (dueAt(p) <= now && now < p.endsAt) at(dueAt(p), p.place);
    // Over and nobody marked it: they may be there now, so an older place is no longer sure.
    else if (p.endsAt <= now) {
      const to = placeRegion(p.place)?.state;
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
  const t = dictionaryFor(locale);
  // For a member of the assembly not even the name of a Delhi place is shown.
  const hide = !delhi && !!last && (last.region?.state === "DL" || /delhi|ഡൽഹി|ദില്ലി|parliament|പാർലമെന്റ്/iu.test(last.place));
  const day = last ? istDateKey(last.at) : "";
  const time = last ? clockWords(toInputDateTime(last.at).slice(11, 16), locale, { am: t.prog.am, pm: t.prog.pm, parts: t.dayPart }) : "";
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
  return { ...base, kind: "state", state: stateName(state, locale), near };
});

/** The days (IST) of this range that are Delhi days: by a programme's place, or marked by hand. Empty for a member of the assembly. */
export async function delhiDays(from: string, to: string): Promise<Map<string, "hand" | "place">> {
  const out = new Map<string, "hand" | "place">();
  const member = await getMember();
  if (!member || !showsDelhi(member.post)) return out;
  const [hand, programmes] = await Promise.all([
    prisma.delhiDay.findMany({ where: { day: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }, select: { day: true } }),
    prisma.programme.findMany({ where: { ...LIVE, status: { in: ["planned", "attended"] }, place: { isNot: null }, startsAt: { lt: istDayRange(to).end }, endsAt: { gt: istDayRange(from).start } }, select: { startsAt: true, endsAt: true, place: PLACE } }),
  ]);
  for (const h of hand) out.set(h.day.toISOString().slice(0, 10), "hand");
  for (const p of programmes) {
    if (placeRegion(p.place!)?.state !== "DL") continue;
    const last = istDateKey(new Date(p.endsAt.getTime() - 1));
    for (let d = istDateKey(p.startsAt) < from ? from : istDateKey(p.startsAt); d <= last && d <= to; d = addDaysKey(d, 1)) if (!out.has(d)) out.set(d, "place");
  }
  return out;
}
