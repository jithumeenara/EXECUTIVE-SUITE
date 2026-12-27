"use server";

import { revalidatePath } from "next/cache";
import { askWhen, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { timesKey } from "@/lib/day-note";
import { isUuid } from "@/lib/ids";
import { readClock } from "@/i18n/format";
import { istDateKey } from "@/lib/time";
import { checkTrip, roadKey, type TripStep } from "@/lib/trip-rules";
import { askAgain, inApp } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { carryCrew } from "@/server/day-crew";
import { guarded } from "@/server/guarded";
import { placeRow, readPlace } from "@/server/places";
import { programmeBefore } from "@/server/programme-plan";
import { startOf } from "@/server/stays";
import { attendIn, liveProgramme, lockedProgramme, markTripIn, setTimesIn, whenAsked } from "@/server/trip-marks";

// The travel of a programme (app-18, app-19): who drives, which vehicle, who goes along, the
// office's own km and minutes, and "Left" / "Arrived". Every action: authorize, check, one
// transaction with the programme row locked and the audit line, then revalidate. The version the
// page showed is posted, so a stale sheet or a repeated tap changes nothing.

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

/** ശരി in the travel sheet. */
export async function saveTrip(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    if (!isUuid(id)) return refuse("invalid");
    const c = checkTrip({ driver: str(form, "driver"), vehicle: str(form, "vehicle"), people: form.getAll("people").map(String), km: str(form, "km"), minutes: str(form, "minutes"), from: str(form, "from") });
    if (!c.ok) return refuse(c.say, c.fields);
    const v = c.value;
    // Where the day starts, asked on its first programme (DECISIONS 35): where the night was spent,
    // one of the homes or offices (its id), or another place. Without the question (a later programme) nothing changes.
    const start = str(form, "start");
    if (start && !["stay", "other"].includes(start) && !isUuid(start)) return refuse("invalid");
    if (start === "other" && !v.from) return refuse("placeMissing", ["from"]);
    // A starting place that was not changed is kept without a new look-up.
    const fromChanged = start === "other" && v.from !== str(form, "fromWas").trim();
    const place = fromChanged ? await readPlace(v.from, user.id) : ({ ok: true, found: null } as const);
    if (!place.ok) return refuse(place.say, ["from"]);

    // Where that day starts, read before the save holds anything.
    const of = v.ownKm !== null || v.ownMinutes !== null ? await prisma.programme.findUnique({ where: { id }, select: { startsAt: true } }) : null;
    const dayStart = of ? await startOf(istDateKey(of.startsAt)) : null;

    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      if (!liveProgramme(p)) return refuse("tripNotLive");
      const trip = await tx.trip.findUnique({ where: { programmeId: id }, include: { people: { select: { personId: true } } } });
      if (String(trip?.version ?? 0) !== str(form, "version")) return refuse("stale");

      // Only people and vehicles that are in use, or already on this trip, may be chosen.
      // Held until this is saved, so that nobody is deleted or switched off in between.
      const chosen = [...v.people, ...(v.driverId ? [v.driverId] : [])].sort();
      if (chosen.length) await tx.$queryRaw`SELECT 1 FROM "people" WHERE "id" = ANY(${chosen}::uuid[]) ORDER BY "id" FOR SHARE`;
      const was = new Set(trip?.people.map((x) => x.personId) ?? []);
      if (v.driverId) {
        const d = await tx.person.findUnique({ where: { id: v.driverId }, select: { active: true, role: true, deletedAt: true } });
        if (!d || d.deletedAt || (v.driverId !== trip?.driverId && (!d.active || d.role !== "driver"))) return refuse("tripChoiceGone");
      }
      if (v.vehicleId) {
        const car = await tx.vehicle.findUnique({ where: { id: v.vehicleId }, select: { active: true } });
        if (!car || (v.vehicleId !== trip?.vehicleId && !car.active)) return refuse("tripChoiceGone");
      }
      if (v.people.length) {
        const found = await tx.person.findMany({ where: { id: { in: v.people } }, select: { id: true, active: true, deletedAt: true } });
        if (found.length !== v.people.length || found.some((x) => x.deletedAt || (!x.active && !was.has(x.id)))) return refuse("tripChoiceGone");
      }
      let fromPlaceId = trip?.fromPlaceId ?? null;
      if (start === "stay") fromPlaceId = null;
      else if (isUuid(start)) {
        // Held until this is saved, so that it is not taken off the list in between.
        const [b] = await tx.$queryRaw<{ placeId: string; ended: boolean }[]>`SELECT "placeId", "endedAt" IS NOT NULL AS "ended" FROM "member_bases" WHERE "id" = ${start}::uuid FOR SHARE`;
        if (!b || (b.ended && b.placeId !== trip?.fromPlaceId)) return refuse("startNotSet");
        fromPlaceId = b.placeId;
      } else if (fromChanged) fromPlaceId = await placeRow(tx, place.found, user.id);

      // The road these km and minutes are for: another programme put before it later has its own.
      let ownRoad: string | null = null;
      if (v.ownKm !== null || v.ownMinutes !== null) {
        const day = istDateKey(p.startsAt);
        const before = await programmeBefore(tx, id, day);
        ownRoad = roadKey(before?.id ?? null, before ? before.placeId : (fromPlaceId ?? (dayStart?.place.id || null)), p.placeId);
      }
      const data = { driverId: v.driverId, vehicleId: v.vehicleId, ownKm: v.ownKm, ownMinutes: v.ownMinutes, ownRoad, fromPlaceId, updatedById: user.id };
      const saved = trip
        ? await tx.trip.update({ where: { id: trip.id }, data: { ...data, version: { increment: 1 } }, select: { id: true } })
        : await tx.trip.create({ data: { ...data, programmeId: id, createdById: user.id }, select: { id: true } });
      const gone = [...was].filter((x) => !v.people.includes(x));
      if (gone.length) await tx.tripPerson.deleteMany({ where: { tripId: saved.id, personId: { in: gone } } });
      const added = v.people.filter((x) => !was.has(x));
      if (added.length) await tx.tripPerson.createMany({ data: added.map((personId) => ({ tripId: saved.id, personId })), skipDuplicates: true });

      await audit(tx, actorOf(user), "app", {
        action: "trip.save",
        entityType: "programme",
        entityId: id,
        summary: `Travel of ${p.title} changed`,
        before: trip ? { driverId: trip.driverId, vehicleId: trip.vehicleId, people: [...was], ownKm: trip.ownKm, ownMinutes: trip.ownMinutes, fromPlaceId: trip.fromPlaceId } : {},
        after: { driverId: v.driverId, vehicleId: v.vehicleId, people: v.people, ownKm: v.ownKm, ownMinutes: v.ownMinutes, fromPlaceId },
      });
      // The rest of the day follows, unless this is for one programme only.
      const now = { driverId: v.driverId, vehicleId: v.vehicleId, people: v.people };
      const before = { driverId: trip?.driverId ?? null, vehicleId: trip?.vehicleId ?? null, people: [...was] };
      const rest = str(form, "only") === "1" ? 0 : await carryCrew(tx, user, p, before, now);
      return { ok: true as const, say: rest ? ("tripSavedDay" as const) : ("tripSaved" as const) };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** പുറപ്പെട്ടു, then എത്തി: one button, marked by a person with the time it was tapped. */
export async function markTrip(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    const shown = str(form, "step") as TripStep;
    if (!isUuid(id) || (shown !== "left" && shown !== "arrived")) return refuse("invalid");
    // Tapped late it is asked when it was: on time, now, or a time of one's own.
    const given = form.has("clock") ? readClock(str(form, "clock").slice(0, 20)) : null;
    if (form.has("clock") && !given) return refuse("timeWrong", ["clock"]);
    const at = given ? { clock: given } : str(form, "at") === "now" ? ("now" as const) : undefined;
    const now = new Date();
    const when = at ? null : await whenAsked(id, shown, now);
    if (when) return askWhen(when);
    return prisma.$transaction(async (tx) => {
      const r = await markTripIn(tx, inApp(user), id, shown, now, at);
      return r.ok ? { ok: true as const, say: r.say } : r;
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** When they left, arrived and left from there, given or corrected by hand. */
export async function saveTripTimes(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    if (!isUuid(id)) return refuse("invalid");
    return prisma.$transaction((tx) => setTimesIn(tx, inApp(user), id, str(form, "version"), { left: str(form, "left"), arrived: str(form, "arrived"), over: str(form, "over"), overWas: str(form, "overWas") }));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Times that look wrong are right: why, kept with the two times it was said for. */
export async function keepOddTimes(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    const reason = str(form, "reason").replace(/\s+/g, " ").trim();
    if (!isUuid(id)) return refuse("invalid");
    if (!reason) return refuse("reasonWhy", ["reason"]);
    if (reason.length > 300) return refuse("invalid", ["reason"]);
    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, departedAt: true, arrivedAt: true, timesReasonFor: true } });
      if (!trip?.departedAt || !trip.arrivedAt || timesKey(trip.departedAt, trip.arrivedAt) !== str(form, "shown")) return refuse("stale");
      // A second tap finds it said already.
      if (trip.timesReasonFor === str(form, "shown")) return { ok: true as const, say: "saved" as const };
      await tx.trip.update({ where: { id: trip.id }, data: { timesReason: reason, timesReasonFor: str(form, "shown"), updatedById: user.id, version: { increment: 1 } } });
      await audit(tx, actorOf(user), "app", { action: "trip.timesKept", entityType: "programme", entityId: id, summary: `${p.title}: the times are right`, after: { reason } });
      return { ok: true as const, say: "saved" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** A mark tapped by mistake: the last one (arrived, else left) is taken back. */
export async function undoTripMark(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    const what = str(form, "what");
    if (!isUuid(id) || (what !== "left" && what !== "arrived")) return refuse("invalid");
    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, version: true, departedAt: true, arrivedAt: true } });
      if (!trip || String(trip.version) !== str(form, "version")) return refuse("stale");
      const last = trip.arrivedAt ? "arrived" : trip.departedAt ? "left" : null;
      if (last !== what) return refuse("stale");
      const data =
        what === "arrived"
          ? { arrivedAt: null, arrivedById: null, arrivedByPersonId: null, arrivedVia: null }
          : { departedAt: null, departedById: null, departedByPersonId: null, departedVia: null };
      await tx.trip.update({ where: { id: trip.id }, data: { ...data, updatedById: user.id, version: { increment: 1 } } });
      await askAgain(tx, p, what === "left" ? "leftYet" : "arrivedYet");
      await audit(tx, actorOf(user), "app", {
        action: "trip.undo",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: "${what}" taken back`,
        before: { [what]: (what === "arrived" ? trip.arrivedAt : trip.departedAt)?.toISOString() ?? null },
      });
      await attendIn(tx, id, new Date());
      return { ok: true as const, say: "undone" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
