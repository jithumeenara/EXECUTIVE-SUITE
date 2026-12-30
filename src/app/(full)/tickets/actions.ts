"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { isUuid } from "@/lib/ids";
import { byRailOrAir, isRideBy } from "@/lib/journey-rules";
import { parseISTDateTime } from "@/lib/time";
import { checkLeg, freePosition, MAX_LEGS } from "@/lib/trip-rules";
import { inApp } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { removeStoredFile, storeFile, type PreparedFile } from "@/server/files";
import { guardedCars } from "@/server/guarded";
import { cancelLegIn, endLinks, filesOfLeg, LEG_FILES, legEntity, legName, lockedLeg, markLegIn, retimeLegIn, uncancelLegIn, unmarkLegIn } from "@/server/journeys";
import { placeRow, readNamedPlace, type Found } from "@/server/places";
import { eyesOf, mustSee, mustSeeLeg } from "@/server/private";
import { liveProgramme, lockedProgramme } from "@/server/trip-marks";
import { prepared } from "@/server/uploads";

// Flights, trains and other parts of a journey (update 7). Every action: authorize, check, one
// transaction with the row locked, the audit line, then revalidate. The ticket number and every phone
// are sealed and never in the history: only that they are there.

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
};
type Tx = Prisma.TransactionClient;
const again = <T extends ActionResult>(r: T): T => {
  if (r.ok) revalidatePath("/", "layout");
  return r;
};
/** "date" + "HH:MM" of the form, as IST. */
const when = (form: FormData, k: string) => parseISTDateTime(`${str(form, `${k}On`)}T${str(form, k)}`);

/** Adds a flight, train or other part to a programme's journey, or changes one (with `legId`), with its ticket's photo or PDF. */
export async function saveTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  let stored: string | null = null;
  let old: string | null = null;
  try {
    const result = await guardedCars(async () => {
      const user = await authorize();
      const programmeId = str(form, "programmeId");
      const legId = str(form, "legId");
      if (legId ? !isUuid(legId) : !isUuid(programmeId)) return refuse("invalid");
      await (legId ? mustSeeLeg(user, legId) : mustSee(user, programmeId));
      const departs = when(form, "departs");
      const arrives = when(form, "arrives");
      const input = { mode: str(form, "mode"), from: str(form, "from"), to: str(form, "to"), carrier: str(form, "carrier"), ticket: str(form, "ticket"), note: str(form, "note") };
      // Everything that can be wrong without the database is said before a file or a link is read.
      const span = { startsAt: departs ?? new Date(), endsAt: departs ?? new Date() };
      const first = checkLeg(input, departs, arrives, span);
      if (!first.ok) return refuse(first.say, first.fields);
      const places: Record<"from" | "to", Found | null | undefined> = { from: undefined, to: undefined };
      for (const end of ["from", "to"] as const) {
        const link = str(form, `${end}Link`);
        if (!link) continue;
        const r = await readNamedPlace(input[end], link.slice(0, 2000), user.id);
        if (!r.ok) return refuse(r.say, [`${end}Link`]);
        places[end] = r.found;
      }
      const picked = form.get("file");
      let file: PreparedFile | null = null;
      if (picked instanceof File && picked.size > 0) {
        const f = await prepared(picked);
        if (!f.ok) return f.r;
        file = f.file;
        stored = await storeFile(file);
      }
      return prisma.$transaction(async (tx) => {
        const leg = legId ? await tx.tripLeg.findUnique({ where: { id: legId }, select: { trip: { select: { programmeId: true } } } }) : null;
        if (legId && !leg) return refuse("gone");
        const pid = legId ? (leg!.trip?.programmeId ?? null) : programmeId;
        // The programme first, then the ticket: the same order everywhere.
        const p = pid ? await lockedProgramme(tx, pid) : null;
        if (pid && !p) return refuse("gone");
        const cur = legId ? await lockedLeg(tx, legId) : null;
        if (legId && (!cur || (cur.trip?.programmeId ?? null) !== pid)) return refuse("stale");
        if (cur && String(cur.version) !== str(form, "version")) return refuse("stale");
        if (cur?.cancelledAt) return refuse("legGone");
        if (p && !legId && !liveProgramme(p)) return refuse("tripNotLive");
        const c = checkLeg(input, departs, arrives, p && liveProgramme(p) ? p : span);
        if (!c.ok) return refuse(c.say, c.fields);
        const v = c.value;
        const trip = p && !cur ? await tx.trip.findUnique({ where: { programmeId: p.id }, select: { id: true, legs: { select: { id: true, position: true, mode: true, fromText: true, toText: true, departsAt: true } } } }) : null;
        // The same one sent twice (a second tap) is kept once.
        if (!cur && trip?.legs.some((l) => l.mode === v.mode && +l.departsAt === +v.departsAt && l.fromText === v.fromText && l.toText === v.toText)) return done("legSaved");
        const position = cur ? cur.position : freePosition(trip?.legs.map((l) => l.position) ?? []);
        if (position === null || (trip && trip.legs.length >= MAX_LEGS)) return refuse("tooManyLegs");

        const place = async (end: "from" | "to", now: string, was?: string) => {
          if (places[end]) return { [`${end}PlaceId`]: await placeRow(tx, places[end]!, user.id, p?.kind === "private" ? await eyesOf(user.id) : null) };
          // Another name is another place; the old position does not stay with it.
          return cur && now === was ? {} : { [`${end}PlaceId`]: null };
        };
        const data = {
          mode: v.mode,
          fromText: v.fromText,
          toText: v.toText,
          departsAt: v.departsAt,
          arrivesAt: v.arrivesAt,
          carrier: v.carrier,
          ticketSealed: sealField(v.ticket, FIELD.ticket),
          note: v.note,
          ...(await place("from", v.fromText, cur?.fromText)),
          ...(await place("to", v.toText, cur?.toText)),
          // The time was typed on the ticket itself: it is the planned one again.
          ...(cur && (+cur.departsAt !== +v.departsAt || +cur.arrivesAt !== +v.arrivesAt) ? { plannedDepartsAt: null, plannedArrivesAt: null } : {}),
          ...(file && stored ? { fileName: file.fileName.slice(0, 200), fileType: file.contentType, fileSize: file.bytes.length, fileKey: stored } : {}),
        };
        let id = legId;
        if (cur) {
          await tx.tripLeg.update({ where: { id: cur.id }, data: { ...data, version: { increment: 1 } } });
          if (cur.trip) await tx.trip.update({ where: { id: cur.trip.id }, data: { version: { increment: 1 }, updatedById: user.id } });
          // Another place is not told to who had the old one.
          if (v.toText !== cur.toText || v.mode !== cur.mode || places.to) await endLinks(tx, cur.id, ["fill", "driver"]);
          if (file) old = cur.fileKey;
        } else {
          const t = trip
            ? await tx.trip.update({ where: { id: trip.id }, data: { kind: "long", version: { increment: 1 }, updatedById: user.id }, select: { id: true } })
            : await tx.trip.create({ data: { programmeId: p!.id, kind: "long", createdById: user.id, updatedById: user.id }, select: { id: true } });
          id = (await tx.tripLeg.create({ data: { ...data, tripId: t.id, position }, select: { id: true } })).id;
        }
        const shown = (x: { mode: string; fromText: string; toText: string; departsAt: Date; arrivesAt: Date; carrier: string | null }, ticket: boolean, hasFile: boolean) => ({ mode: x.mode, from: x.fromText, to: x.toText, departsAt: x.departsAt.toISOString(), arrivesAt: x.arrivesAt.toISOString(), carrier: x.carrier, ticket: ticket ? "given" : null, file: hasFile ? "given" : null });
        await audit(tx, actorOf(user), "app", {
          action: cur ? "trip.leg.change" : "trip.leg.add",
          ...(p ? { entityType: "programme", entityId: p.id } : legEntity(cur!)),
          summary: `${p ? `${p.title}: ` : ""}${v.mode} ${v.fromText} → ${v.toText}${cur ? " changed" : " added"}`,
          before: cur ? shown(cur, !!cur.ticketSealed, !!cur.fileKey) : undefined,
          after: { ...shown(v, !!v.ticket, !!file || !!cur?.fileKey), id },
        });
        if (file) stored = null; // kept: it belongs to the row now
        return done("legSaved");
      });
    });
    if (!result.ok) old = null;
    return again(result);
  } finally {
    if (stored) await removeStoredFile(stored);
    if (old) await removeStoredFile(old);
  }
}

/** Reads the id, then one locked change in a transaction. */
const change = (form: FormData, fn: (tx: Tx, id: string, version: string, d: ReturnType<typeof inApp>, now: Date) => Promise<ActionResult>) =>
  guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!isUuid(id)) return refuse("invalid");
    await mustSeeLeg(user, id);
    return prisma.$transaction((tx) => fn(tx, id, str(form, "version"), inApp(user), new Date()));
  });

export async function markTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  const step = str(form, "step");
  if (step !== "boarded" && step !== "landed") return refuse("invalid");
  return again(await change(form, (tx, id, _v, d, now) => markLegIn(tx, d, id, step, now)));
}
export async function undoTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  return again(await change(form, (tx, id, v, d) => unmarkLegIn(tx, d, id, v)));
}
export async function cancelTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  return again(await change(form, (tx, id, v, d, now) => cancelLegIn(tx, d, id, v, now)));
}
export async function restoreTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  return again(await change(form, (tx, id, v, d) => uncancelLegIn(tx, d, id, v)));
}
/** A new time, given once: "it leaves at" and, when it is known, "it arrives at". */
export async function retimeTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  const departs = when(form, "departs");
  const arrives = str(form, "arrives") ? when(form, "arrives") : null;
  if (!departs || (str(form, "arrives") && !arrives)) return refuse("legTimesMissing", [departs ? "arrives" : "departs"]);
  return again(await change(form, (tx, id, v, d) => retimeLegIn(tx, d, id, v, departs, arrives)));
}

/** Takes it off the journey, with its file. */
export async function removeTicket(_: ActionState, form: FormData): Promise<ActionResult> {
  let keys: string[] = [];
  let goTo = "";
  const r = await change(form, async (tx, id, version, d) => {
    const l = await lockedLeg(tx, id);
    if (!l) return refuse("gone");
    if (String(l.version) !== version) return refuse("stale");
    keys = filesOfLeg(await tx.tripLeg.findUniqueOrThrow({ where: { id }, select: LEG_FILES }));
    await tx.tripLeg.delete({ where: { id } });
    if (l.trip) await tx.trip.update({ where: { id: l.trip.id }, data: { kind: (await tx.tripLeg.count({ where: { tripId: l.trip.id } })) ? "long" : "road", version: { increment: 1 } } });
    await audit(tx, d.actor, "app", { action: "trip.leg.remove", ...legEntity(l), summary: `${legName(l)} removed`, before: { mode: l.mode, from: l.fromText, to: l.toText, departsAt: l.departsAt.toISOString(), arrivesAt: l.arrivesAt.toISOString() } });
    const p = l.trip?.programmeId ?? l.cancelledForId;
    goTo = p ? `/programmes/${p}/trip` : "/calendar";
    return done("legRemoved");
  });
  await Promise.all((r.ok ? keys : []).map((k) => removeStoredFile(k)));
  again(r);
  if (r.ok) redirect(goTo);
  return r;
}

/** Only the photo or PDF of the ticket goes. */
export async function dropTicketFile(_: ActionState, form: FormData): Promise<ActionResult> {
  let key: string | null = null;
  const r = await change(form, async (tx, id, version, d) => {
    const l = await lockedLeg(tx, id);
    if (!l) return refuse("gone");
    if (!l.fileKey) return done("legRemoved");
    if (String(l.version) !== version) return refuse("stale");
    await tx.tripLeg.update({ where: { id }, data: { fileKey: null, fileName: null, fileType: null, fileSize: null, version: { increment: 1 } } });
    await audit(tx, d.actor, "app", { action: "ticket.file", ...legEntity(l), summary: `${legName(l)}: the ticket's file removed` });
    key = l.fileKey;
    return done("legRemoved");
  });
  if (r.ok && key) await removeStoredFile(key);
  return again(r);
}

const line = (v: string, max: number) => v.replace(/\s+/g, " ").slice(0, max) || null;

/** The vehicle at the other end: who arranges it, its driver, the vehicle, where it waits, until when. */
export async function saveRide(_: ActionState, form: FormData): Promise<ActionResult> {
  let photo: string | null = null;
  const r = await change(form, async (tx, id, version, d) => {
      const by = str(form, "by");
      if (by && !isRideBy(by)) return refuse("invalid");
      const none = str(form, "none") === "1";
      const person = none ? "" : str(form, "driverId");
      if (person && !isUuid(person)) return refuse("invalid");
      const phones = { driverPhone: none || person ? "" : str(form, "driverPhone"), arrangerPhone: none ? "" : str(form, "arrangerPhone") };
      for (const [k, v] of Object.entries(phones)) if (v && !(/^[0-9+\-() ]{6,40}$/.test(v) && v.replace(/\D/g, "").length >= 6 && v.replace(/\D/g, "").length <= 15)) return refuse("phoneInvalid", [k]);
      const driver = none || person ? null : line(str(form, "driver"), 120);
      if (!none && !by && !person && !driver) return refuse("rideEmpty", ["by"]);
      const l = await lockedLeg(tx, id);
      if (!l) return refuse("gone");
      if (String(l.version) !== version) return refuse("stale");
      if (l.cancelledAt || !byRailOrAir(l.mode)) return refuse("legGone");
      // A person switched off may stay where they are already.
      if (person && person !== l.pickupPersonId) {
        await tx.$queryRaw`SELECT 1 FROM "people" WHERE "id" = ${person}::uuid FOR SHARE`;
        const who = await tx.person.findUnique({ where: { id: person }, select: { active: true } });
        if (!who?.active) return refuse("tripChoiceGone");
      }
      const data = {
        rideBy: none || !by ? null : by,
        rideState: none ? "no" : by ? "asked" : "none",
        rideArranger: none ? null : line(str(form, "arranger"), 120),
        rideArrangerPhoneSealed: sealField(phones.arrangerPhone, FIELD.ridePhone),
        pickupPersonId: person || null,
        pickupName: driver,
        pickupPhoneSealed: sealField(phones.driverPhone, FIELD.pickupPhone),
        rideVehicle: none ? null : line(str(form, "vehicle"), 80),
        rideWait: none ? null : line(str(form, "wait"), 160),
        rideWhole: none || str(form, "only") !== "1",
      };
      // The photo is of the vehicle that was there: another one, or none, has another face.
      const photoGoes = !!l.ridePhotoKey && data.rideVehicle !== l.rideVehicle;
      await tx.tripLeg.update({ where: { id }, data: { ...data, ...(photoGoes ? { ridePhotoKey: null, ridePhotoType: null } : {}), version: { increment: 1 } } });
      if (photoGoes) photo = l.ridePhotoKey;
      if (l.trip) await tx.trip.update({ where: { id: l.trip.id }, data: { version: { increment: 1 } } });
      if (data.pickupPersonId !== l.pickupPersonId || data.pickupName !== l.pickupName || phones.driverPhone !== (openField(l.pickupPhoneSealed, FIELD.pickupPhone) ?? "")) await endLinks(tx, id, ["driver"]);
      // A driver is there, nobody is needed, or somebody else arranges it: nothing is left to fill in.
      if (none || person || driver || data.rideBy !== l.rideBy || data.rideArranger !== l.rideArranger || phones.arrangerPhone !== (openField(l.rideArrangerPhoneSealed, FIELD.ridePhone) ?? "")) await endLinks(tx, id, ["fill"]);
      const shown = (x: typeof data) => ({ by: x.rideBy, state: x.rideState, arranger: x.rideArranger ? "given" : null, driver: x.pickupPersonId ?? (x.pickupName ? "typed" : null), vehicle: x.rideVehicle, wait: x.rideWait, whole: x.rideWhole });
      await audit(tx, d.actor, "app", { action: "ticket.ride", ...legEntity(l), summary: `${legName(l)}: vehicle there`, before: shown(l as unknown as typeof data), after: shown(data) });
      return done("rideSaved");
  });
  // Only once it is really saved.
  if (r.ok && photo) await removeStoredFile(photo);
  return again(r);
}
