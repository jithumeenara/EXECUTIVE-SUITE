"use server";

import { revalidatePath } from "next/cache";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { onSchedule } from "@/lib/programme-rules";
import { FIELD, sealField } from "@/lib/field-crypto";
import { parseISTDateTime } from "@/lib/time";
import { checkLeg, checkTrip, freePosition, mayMark, type TripStep } from "@/lib/trip-rules";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { placeRow, readPlace } from "@/server/places";

// The travel of a programme (app-18, app-19): who drives, which vehicle, who goes along, the
// office's own km and minutes, and "Left" / "Arrived". Every action: authorize, check, one
// transaction with the programme row locked and the audit line, then revalidate. The version the
// page showed is posted, so a stale sheet or a repeated tap changes nothing.

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** The programme, locked, if its travel may be changed. */
async function lockedProgramme(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
  if (!rows[0]) return null;
  return tx.programme.findUniqueOrThrow({ where: { id }, select: { id: true, title: true, startsAt: true, endsAt: true, status: true, invitation: true } });
}

const live = (p: { status: string; invitation: string | null }) => onSchedule(p) && p.status !== "cancelled" && p.status !== "postponed";

/** ശരി in the travel sheet. */
export async function saveTrip(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    if (!isUuid(id)) return refuse("invalid");
    const c = checkTrip({ driver: str(form, "driver"), vehicle: str(form, "vehicle"), people: form.getAll("people").map(String), km: str(form, "km"), minutes: str(form, "minutes"), from: str(form, "from") });
    if (!c.ok) return refuse(c.say, c.fields);
    const v = c.value;
    // A starting place that was not changed is kept without a new look-up.
    const fromChanged = (v.from ?? "") !== str(form, "fromWas").trim();
    const place = fromChanged ? await readPlace(v.from, user.id) : ({ ok: true, found: null } as const);
    if (!place.ok) return refuse(place.say, ["from"]);

    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      if (!live(p)) return refuse("tripNotLive");
      const trip = await tx.trip.findUnique({ where: { programmeId: id }, include: { people: { select: { personId: true } } } });
      if (String(trip?.version ?? 0) !== str(form, "version")) return refuse("stale");

      // Only people and vehicles that are in use, or already on this trip, may be chosen.
      const was = new Set(trip?.people.map((x) => x.personId) ?? []);
      if (v.driverId) {
        const d = await tx.person.findUnique({ where: { id: v.driverId }, select: { active: true, role: true } });
        if (!d || (v.driverId !== trip?.driverId && (!d.active || d.role !== "driver"))) return refuse("tripChoiceGone");
      }
      if (v.vehicleId) {
        const car = await tx.vehicle.findUnique({ where: { id: v.vehicleId }, select: { active: true } });
        if (!car || (v.vehicleId !== trip?.vehicleId && !car.active)) return refuse("tripChoiceGone");
      }
      if (v.people.length) {
        const found = await tx.person.findMany({ where: { id: { in: v.people } }, select: { id: true, active: true } });
        if (found.length !== v.people.length || found.some((x) => !x.active && !was.has(x.id))) return refuse("tripChoiceGone");
      }
      const fromPlaceId = fromChanged ? await placeRow(tx, place.found, user.id) : (trip?.fromPlaceId ?? null);

      const data = { driverId: v.driverId, vehicleId: v.vehicleId, ownKm: v.ownKm, ownMinutes: v.ownMinutes, fromPlaceId, updatedById: user.id };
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
      return { ok: true as const, say: "tripSaved" as const };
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
    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      if (!live(p)) return refuse("tripNotLive");
      const now = new Date();
      const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, departedAt: true, arrivedAt: true } });
      // A repeated tap (or a second phone) finds it marked already: nothing changes the second time.
      if ((shown === "left" && trip?.departedAt) || (shown === "arrived" && trip?.arrivedAt)) return { ok: true as const };
      const ok = mayMark(shown, trip, p, now);
      if (!ok.ok) return refuse(ok.say);
      if (shown === "left") {
        const mark = { departedAt: now, departedById: user.id, departedVia: "app", updatedById: user.id };
        if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...mark, version: { increment: 1 } } });
        else await tx.trip.create({ data: { ...mark, programmeId: id, createdById: user.id } });
      } else {
        await tx.trip.update({ where: { id: trip!.id }, data: { arrivedAt: now, arrivedById: user.id, arrivedVia: "app", updatedById: user.id, version: { increment: 1 } } });
      }
      await audit(tx, actorOf(user), "app", {
        action: shown === "left" ? "trip.left" : "trip.arrived",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: ${shown === "left" ? "left" : "arrived"}`,
        after: { at: now.toISOString() },
      });
      return { ok: true as const, say: shown === "left" ? ("leftSaved" as const) : ("arrivedSaved" as const) };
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
      await audit(tx, actorOf(user), "app", {
        action: "trip.undo",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: "${what}" taken back`,
        before: { [what]: (what === "arrived" ? trip.arrivedAt : trip.departedAt)?.toISOString() ?? null },
      });
      return { ok: true as const, say: "undone" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Adds a flight, train, car or bus leg to the trip, or changes one (with legId). */
export async function saveLeg(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    const legId = str(form, "legId");
    if (!isUuid(id) || (legId && !isUuid(legId))) return refuse("invalid");
    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      if (!live(p)) return refuse("tripNotLive");
      const trip = await tx.trip.findUnique({
        where: { programmeId: id },
        include: { legs: { select: { id: true, position: true, mode: true, fromText: true, toText: true, departsAt: true, arrivesAt: true, carrier: true, ticketSealed: true, pickupPersonId: true, pickupName: true } } },
      });
      const old = legId ? trip?.legs.find((l) => l.id === legId) : undefined;
      if (String(trip?.version ?? 0) !== str(form, "version")) return refuse("stale");
      const c = checkLeg(
        { mode: str(form, "mode"), from: str(form, "from"), to: str(form, "to"), carrier: str(form, "carrier"), ticket: str(form, "ticket"), pickupPerson: str(form, "pickupPerson"), pickupName: str(form, "pickupName"), pickupPhone: str(form, "pickupPhone"), note: str(form, "note") },
        parseISTDateTime(str(form, "departs")),
        parseISTDateTime(str(form, "arrives")),
        p,
      );
      if (!c.ok) return refuse(c.say, c.fields);
      const v = c.value;
      // A person switched off may stay on the leg they are already on.
      if (v.pickupPersonId && v.pickupPersonId !== old?.pickupPersonId) {
        const who = await tx.person.findUnique({ where: { id: v.pickupPersonId }, select: { active: true } });
        if (!who?.active) return refuse("tripChoiceGone");
      }
      if (legId && !old) return refuse("gone");
      const position = legId ? null : freePosition(trip?.legs.map((l) => l.position) ?? []);
      if (!legId && position === null) return refuse("tooManyLegs");

      const t = trip
        ? await tx.trip.update({ where: { id: trip.id }, data: { kind: "long", version: { increment: 1 }, updatedById: user.id }, select: { id: true } })
        : await tx.trip.create({ data: { programmeId: id, kind: "long", createdById: user.id, updatedById: user.id }, select: { id: true } });
      const data = {
        mode: v.mode,
        fromText: v.fromText,
        toText: v.toText,
        departsAt: v.departsAt,
        arrivesAt: v.arrivesAt,
        carrier: v.carrier,
        ticketSealed: sealField(v.ticket, FIELD.ticket),
        pickupPersonId: v.pickupPersonId,
        pickupName: v.pickupName,
        pickupPhoneSealed: sealField(v.pickupPhone, FIELD.pickupPhone),
        note: v.note,
      };
      if (legId) await tx.tripLeg.update({ where: { id: legId }, data });
      else await tx.tripLeg.create({ data: { ...data, tripId: t.id, position: position! } });
      // Never the ticket number or a phone in the history: only that they are there.
      const shown = { mode: v.mode, from: v.fromText, to: v.toText, departsAt: v.departsAt.toISOString(), arrivesAt: v.arrivesAt.toISOString(), carrier: v.carrier, ticket: v.ticket ? "given" : null, pickup: v.pickupPersonId ?? (v.pickupName ? "typed" : null) };
      await audit(tx, actorOf(user), "app", {
        action: legId ? "trip.leg.change" : "trip.leg.add",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: ${v.mode} ${v.fromText} → ${v.toText}${legId ? " changed" : " added"}`,
        before: old ? { mode: old.mode, from: old.fromText, to: old.toText, departsAt: old.departsAt.toISOString(), arrivesAt: old.arrivesAt.toISOString(), carrier: old.carrier, ticket: old.ticketSealed ? "given" : null, pickup: old.pickupPersonId ?? (old.pickupName ? "typed" : null) } : undefined,
        after: shown,
      });
      return { ok: true as const, say: "legSaved" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Takes one leg off the trip (the trip keeps its driver and people). */
export async function removeLeg(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    const legId = str(form, "legId");
    if (!isUuid(id) || !isUuid(legId)) return refuse("invalid");
    return prisma.$transaction(async (tx) => {
      const p = await lockedProgramme(tx, id);
      if (!p) return refuse("gone");
      const trip = await tx.trip.findUnique({ where: { programmeId: id }, include: { legs: { select: { id: true, mode: true, fromText: true, toText: true, departsAt: true, arrivesAt: true } } } });
      // Already gone (a second tap): nothing to do.
      const leg = trip?.legs.find((l) => l.id === legId);
      if (!trip || !leg) return { ok: true as const };
      if (String(trip.version) !== str(form, "version")) return refuse("stale");
      await tx.tripLeg.delete({ where: { id: legId } });
      await tx.trip.update({ where: { id: trip.id }, data: { kind: trip.legs.length > 1 ? "long" : "road", version: { increment: 1 }, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", {
        action: "trip.leg.remove",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: ${leg.mode} ${leg.fromText} → ${leg.toText} removed`,
        before: { mode: leg.mode, from: leg.fromText, to: leg.toText, departsAt: leg.departsAt.toISOString(), arrivesAt: leg.arrivesAt.toISOString() },
      });
      return { ok: true as const, say: "legRemoved" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
