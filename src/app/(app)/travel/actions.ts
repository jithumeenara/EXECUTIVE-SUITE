"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { pickupCard, type PickupCardInput } from "@/lib/pickup-card";
import { audit } from "@/lib/audit";
import { AuthorizationError, EVERYONE, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { enumOf, errorState, formObject, istDateTime, optionalText, optionalUuid, phone, requiredText, uuid, zodErrors, type FormState } from "@/lib/forms";
import { JOURNEY_STATUSES, PICKUP_STATUSES, PICKUP_STATUS, TRAVEL_MODES } from "@/lib/labels";
import { averageSpeedKmh } from "@/lib/travel-estimate";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { formatDateTime, formatDuration, formatTime, minutesBetween, todayKey } from "@/lib/time";
import { journeyAllowed, tripEnds } from "@/lib/staff-access";
import { JOURNEY_RECORD_LEAD_HOURS, journeyTooEarly } from "@/lib/programme-timing";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import { getSpeedAlertKmh } from "@/server/system-settings";
import { isRoadOnly, journeyDistance, safetyAlertRecipients } from "@/server/trip";

const optionalNumber = (label: string, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > max) {
        ctx.addIssue({ code: "custom", message: `${label}: enter a number from 0 to ${max}.` });
        return z.NEVER;
      }
      return n;
    });

const segmentFields = {
  mode: enumOf(TRAVEL_MODES, "travel mode"),
  reference: optionalText(60),
  bookingRef: optionalText(60),
  seat: optionalText(40),
  driverName: optionalText(120),
  driverPhone: phone,
  vehicleNumber: optionalText(30),
  pickupPoint: optionalText(200),
  pickupStatus: enumOf(PICKUP_STATUSES, "pickup status"),
  distanceKm: optionalNumber("Distance", 5000),
  driverId: optionalUuid,
  vehicleId: optionalUuid,
};

/**
 * Fills a leg's driver and vehicle from the Drivers / Vehicles lists when one is chosen (the list wins
 * over typed values), and encrypts the phone. A vehicle's default driver is used if no driver is chosen.
 */
async function withPeople<T extends { driverId?: string | null; vehicleId?: string | null; driverName?: string | null; driverPhone?: string | null; vehicleNumber?: string | null }>(leg: T) {
  const { driverPhone, ...rest } = leg;
  let driverId = leg.driverId ?? null;
  let driverName = leg.driverName ?? null;
  let phoneNumber = driverPhone ?? null;
  let vehicleNumber = leg.vehicleNumber ?? null;
  if (leg.vehicleId) {
    const v = await prisma.vehicle.findFirst({ where: { id: leg.vehicleId, active: true } });
    if (!v) throw new AuthorizationError("Choose a vehicle from the list.");
    vehicleNumber = v.registration;
    // The vehicle's usual driver, only while that driver is still active.
    if (!driverId && v.defaultDriverId && (await prisma.driver.count({ where: { id: v.defaultDriverId, active: true, isDriver: true } })) > 0) driverId = v.defaultDriverId;
  }
  if (driverId) {
    const d = await prisma.driver.findFirst({ where: { id: driverId, active: true, isDriver: true } });
    if (!d) throw new AuthorizationError("Choose a driver from the list.");
    driverName = d.name;
    phoneNumber = openField(d.phoneSealed, FIELD.driverPhone) ?? phoneNumber; // a typed phone stays if the list has none
  }
  return { ...rest, driverId, vehicleId: leg.vehicleId ?? null, driverName, vehicleNumber, driverPhoneSealed: sealField(phoneNumber, FIELD.segmentDriverPhone) };
}

const JourneySchema = z
  .object({
    id: z.string().optional(),
    executiveId: uuid,
    fromProgrammeId: optionalUuid,
    toProgrammeId: optionalUuid,
    origin: requiredText("From", 200),
    destination: requiredText("To", 200),
    plannedDeparture: istDateTime("Departure"),
    plannedArrival: istDateTime("Arrival"),
    status: enumOf(JOURNEY_STATUSES, "status"),
    notes: optionalText(2000),
  })
  .refine((v) => v.plannedArrival > v.plannedDeparture, { path: ["plannedArrival"], message: "Arrival must be after departure." })
  .refine((v) => v.plannedArrival.getTime() - v.plannedDeparture.getTime() <= 72 * 3600_000, { path: ["plannedArrival"], message: "A journey can last at most 72 hours." })
  .refine((v) => !v.fromProgrammeId || v.fromProgrammeId !== v.toProgrammeId, { path: ["toProgrammeId"], message: "Choose two different programmes." });

const FirstSegmentSchema = z.object(segmentFields).partial({ pickupStatus: true });

export async function saveJourney(_: FormState, formData: FormData): Promise<FormState> {
  let id: string;
  try {
    const user = await authorize(MANAGERS);
    const raw = formObject(formData);
    const parsed = JourneySchema.safeParse(raw);
    if (!parsed.success) return zodErrors(parsed.error);
    const { id: existingId, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    for (const pid of [data.fromProgrammeId, data.toProgrammeId]) {
      if (!pid) continue;
      const p = await prisma.programme.findUnique({ where: { id: pid }, select: { executiveId: true } });
      if (!p || p.executiveId !== data.executiveId) return { error: "Linked programmes must belong to the same executive." };
    }

    // On create, the form also describes the first (often only) leg.
    let firstSegment: z.infer<typeof FirstSegmentSchema> | null = null;
    if (!existingId && raw.mode) {
      const seg = FirstSegmentSchema.safeParse(raw);
      if (!seg.success) return zodErrors(seg.error);
      firstSegment = seg.data;
    }
    const firstLeg = firstSegment?.mode ? await withPeople(firstSegment) : null;

    id = await prisma.$transaction(async (tx) => {
      if (existingId) {
        const before = await tx.journey.findUnique({ where: { id: existingId } });
        if (!before) throw new AuthorizationError("This journey no longer exists.");
        await assertExecutiveVisible(user, before.executiveId);
        await tx.journey.update({ where: { id: existingId }, data });
        await audit(tx, { actorId: user.id, action: "journey.update", entityType: "journey", entityId: existingId, summary: `Updated journey ${data.origin} → ${data.destination}` });
        return existingId;
      }
      const j = await tx.journey.create({ data });
      if (firstSegment?.mode && firstLeg) {
        await tx.journeySegment.create({
          data: {
            ...firstLeg,
            mode: firstSegment.mode,
            pickupStatus: firstSegment.pickupStatus ?? (firstSegment.mode === "ROAD_ARRANGED_CAR" ? "PENDING" : "NOT_NEEDED"),
            journeyId: j.id,
            position: 1,
            fromPlace: data.origin,
            toPlace: data.destination,
            departAt: data.plannedDeparture,
            arriveAt: data.plannedArrival,
          },
        });
      }
      await audit(tx, { actorId: user.id, action: "journey.create", entityType: "journey", entityId: j.id, summary: `Planned journey ${data.origin} → ${data.destination}` });
      return j.id;
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/travel/${id}`);
}

export async function deleteJourney(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const owner = await prisma.journey.findUnique({ where: { id: id }, select: { executiveId: true } });
  if (!owner) throw new AuthorizationError("This journey no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  await prisma.$transaction(async (tx) => {
    const j = await tx.journey.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "journey.delete", entityType: "journey", entityId: id, summary: `Deleted journey ${j.origin} → ${j.destination}` });
  });
  revalidatePath("/", "layout");
  redirect("/travel");
}

export async function setJourneyStatus(formData: FormData) {
  const user = await authorize(MANAGERS);
  const { id, status } = z.object({ id: uuid, status: enumOf(JOURNEY_STATUSES, "status") }).parse(formObject(formData));
  const owner = await prisma.journey.findUnique({ where: { id: id }, select: { executiveId: true, plannedDeparture: true } });
  if (!owner) throw new AuthorizationError("This journey no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  // Under way or done is a record of what happened: the same window as the Departed / Arrived taps.
  if (journeyTooEarly(status, owner.plannedDeparture)) throw new AuthorizationError(`This journey leaves on ${formatDateTime(owner.plannedDeparture)}. It can be marked under way or completed from ${JOURNEY_RECORD_LEAD_HOURS} hours before that.`);
  await prisma.$transaction(async (tx) => {
    // Only if the departure is still the one checked above.
    const res = await tx.journey.updateMany({ where: { id, plannedDeparture: owner.plannedDeparture }, data: { status } });
    if (res.count === 0) throw new AuthorizationError("Someone else just changed this journey. Reload the page.");
    const j = await tx.journey.findUniqueOrThrow({ where: { id }, select: { origin: true, destination: true } });
    await audit(tx, { actorId: user.id, action: "journey.status", entityType: "journey", entityId: id, summary: `Journey ${j.origin} → ${j.destination}: ${status}` });
  });
  revalidatePath("/", "layout");
}

const SegmentSchema = z
  .object({
    id: z.string().optional(),
    journeyId: uuid,
    fromPlace: requiredText("From", 200),
    toPlace: requiredText("To", 200),
    departAt: istDateTime("Departure"),
    arriveAt: istDateTime("Arrival"),
    notes: optionalText(1000),
    ...segmentFields,
  })
  .refine((v) => v.arriveAt > v.departAt, { path: ["arriveAt"], message: "Arrival must be after departure." });

export async function saveSegment(_: FormState, formData: FormData): Promise<FormState> {
  let journeyId: string;
  try {
    const user = await authorize(MANAGERS);
    const parsed = SegmentSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...form } = parsed.data;
    journeyId = form.journeyId;
    const data = await withPeople(form);
    const journey = await prisma.journey.findUnique({ where: { id: journeyId }, include: { segments: { select: { position: true } } } });
    if (!journey) return { error: "This journey no longer exists." };
    await assertExecutiveVisible(user, journey.executiveId);

    await prisma.$transaction(async (tx) => {
      if (id) {
        const res = await tx.journeySegment.updateMany({ where: { id, journeyId }, data });
        if (res.count === 0) throw new AuthorizationError("This leg no longer exists.");
        await audit(tx, { actorId: user.id, action: "segment.update", entityType: "journey", entityId: journeyId, summary: `Updated leg ${data.fromPlace} → ${data.toPlace}` });
      } else {
        const position = Math.max(0, ...journey.segments.map((s) => s.position)) + 1;
        await tx.journeySegment.create({ data: { ...data, position } });
        await audit(tx, { actorId: user.id, action: "segment.create", entityType: "journey", entityId: journeyId, summary: `Added leg ${data.fromPlace} → ${data.toPlace}` });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/travel/${journeyId}`);
}

export async function deleteSegment(formData: FormData) {
  const user = await authorize(MANAGERS);
  const { id, journeyId } = z.object({ id: uuid, journeyId: uuid }).parse(formObject(formData));
  const owner = await prisma.journey.findUnique({ where: { id: journeyId }, select: { executiveId: true } });
  if (!owner) throw new AuthorizationError("This journey no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  await prisma.$transaction(async (tx) => {
    const res = await tx.journeySegment.deleteMany({ where: { id, journeyId } });
    if (res.count) await audit(tx, { actorId: user.id, action: "segment.delete", entityType: "journey", entityId: journeyId, summary: "Removed a leg" });
  });
  revalidatePath("/", "layout");
  redirect(`/travel/${journeyId}`);
}

/** Pickup coordination: PA marks pickup confirmed / driver arrived / picked up. */
export async function setPickupStatus(formData: FormData) {
  const user = await authorize(MANAGERS);
  const { id, status } = z.object({ id: uuid, status: enumOf(PICKUP_STATUSES, "pickup status") }).parse(formObject(formData));
  const seg = await prisma.journeySegment.findUnique({ where: { id }, select: { journey: { select: { executiveId: true, executive: { select: { userId: true } } } } } });
  if (!seg) throw new AuthorizationError("This leg no longer exists.");
  await assertExecutiveVisible(user, seg.journey.executiveId);
  await prisma.$transaction(async (tx) => {
    const s = await tx.journeySegment.update({ where: { id }, data: { pickupStatus: status } });
    await audit(tx, { actorId: user.id, action: "pickup.status", entityType: "journey", entityId: s.journeyId, summary: `Pickup at ${s.pickupPoint ?? s.fromPlace}: ${PICKUP_STATUS[status].label}` });
    // Driver arrived: the executive gets the pickup card (name, phone, vehicle, pickup point).
    if (status === "DRIVER_ARRIVED" && seg.journey.executive.userId) await sendPickupCard(tx, seg.journey.executive.userId, s, user.id, false);
  });
  revalidatePath("/", "layout");
}

/** Send the pickup card to the executive again (they missed it, or details changed). */
export async function resendPickupCard(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const s = await prisma.journeySegment.findUnique({ where: { id }, include: { journey: { select: { executiveId: true, executive: { select: { userId: true, name: true } } } } } });
  if (!s) throw new AuthorizationError("This leg no longer exists.");
  await assertExecutiveVisible(user, s.journey.executiveId);
  if (!s.journey.executive.userId) throw new AuthorizationError(`${s.journey.executive.name} has no login linked, so the card cannot be sent.`);
  if (s.pickupStatus === "NOT_NEEDED" || s.pickupStatus === "PICKED_UP") throw new AuthorizationError("This pickup is not active.");
  const execUserId = s.journey.executive.userId;
  await prisma.$transaction(async (tx) => {
    await sendPickupCard(tx, execUserId, s, user.id, true);
  });
  revalidatePath("/", "layout");
}

async function sendPickupCard(tx: Prisma.TransactionClient, execUserId: string, s: PickupCardInput & { id: string; journeyId: string }, actorId: string, resend: boolean) {
  const card = pickupCard(s);
  await tx.notification.create({ data: { userId: execUserId, kind: "pickup.driver_arrived", severity: "warning", title: card.title, body: card.body, href: `/travel/${s.journeyId}#leg-${s.id}` } });
  await audit(tx, { actorId, action: resend ? "pickup.card.resend" : "pickup.card.send", entityType: "journey", entityId: s.journeyId, summary: `Pickup card ${resend ? "sent again" : "sent"} to the executive` });
}

// ── Trip taps: departed / arrived ─────────────────────────────
// Anyone who may see the journey (PA, admins, the executive) can record when the car left and arrived.
// On arrival the app works out the average speed of a road journey and alerts the office if it is
// above the limit in System configuration. Times can be corrected (a missed tap); nothing else changes.

const TripSchema = z.object({
  id: uuid,
  kind: z.enum(["departed", "arrived"]),
  at: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim()),
});

export async function recordTrip(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const message = await saveTrip(formData);
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (err) {
    return errorState(err);
  }
}

async function saveTrip(formData: FormData): Promise<string> {
  // Staff logins too, when allowed to mark trips: only journeys they drive, within their range.
  const user = await authorize(EVERYONE);
  const { id, kind, at } = TripSchema.parse(formObject(formData));
  const now = new Date();
  let when = now;
  if (at) {
    const parsed = istDateTime("Time").safeParse(at);
    if (!parsed.success) throw new AuthorizationError("Enter a valid date and time.");
    when = parsed.data;
  }
  if (when.getTime() > now.getTime() + 2 * 60_000) throw new AuthorizationError("That time is in the future.");

  const j = await prisma.journey.findUnique({
    where: { id },
    include: {
      segments: { orderBy: { position: "asc" }, select: { mode: true, distanceKm: true, driverId: true } },
      fromProgramme: { select: { venue: { select: { latitude: true, longitude: true } } } },
      toProgramme: { select: { venue: { select: { latitude: true, longitude: true } } } },
      executive: { select: { id: true, name: true } },
    },
  });
  if (!j) throw new AuthorizationError("This journey no longer exists.");
  await assertExecutiveVisible(user, j.executiveId);
  if (user.role === "staff") {
    if (!user.staff?.markTrips || !journeyAllowed(user.staff, todayKey(), j) || !tripEnds(user.staff, j)[kind]) throw new AuthorizationError("You can mark only your own trips.");
  }
  if (j.status === "CANCELLED") throw new AuthorizationError("This journey is cancelled.");
  const t = (await getDictionary()).staffDay;
  // "Now" never replaces a time already there (an old page, a request sent twice); typing a time does.
  const recorded = kind === "departed" ? j.actualDeparture : j.actualArrival;
  if (!at && recorded) throw new AuthorizationError(fmt(kind === "departed" ? t.alreadyLeft : t.alreadyArrived, { time: formatTime(recorded) }));
  if (when.getTime() < j.plannedDeparture.getTime() - JOURNEY_RECORD_LEAD_HOURS * 3600_000) throw new AuthorizationError("That time is long before the planned departure.");

  const departed = kind === "departed" ? when : j.actualDeparture;
  const arrived = kind === "arrived" ? when : j.actualArrival;
  if (kind === "arrived" && !departed) throw new AuthorizationError("Record the departure first.");
  if (departed && arrived && arrived <= departed) throw new AuthorizationError("Arrival must be after the departure.");

  const distance = isRoadOnly(j) ? journeyDistance(j) : null;
  const speed = arrived ? averageSpeedKmh(distance?.km, departed, arrived) : null;
  const limit = await getSpeedAlertKmh();
  const newlyFast = speed !== null && speed > limit && !(j.averageSpeedKmh !== null && j.averageSpeedKmh > limit);

  await prisma.$transaction(async (tx) => {
    // Only if nobody marked or cancelled it since it was read above.
    const res = await tx.journey.updateMany({
      where: { id, status: j.status, actualDeparture: j.actualDeparture, actualArrival: j.actualArrival },
      data: {
        actualDeparture: departed,
        actualArrival: arrived,
        averageSpeedKmh: speed,
        status: arrived ? "COMPLETED" : "IN_PROGRESS",
      },
    });
    if (res.count === 0) throw new AuthorizationError("Someone changed this trip at the same moment. Reload the page and try again.");
    const trip = `${j.origin} → ${j.destination}`;
    await audit(tx, {
      actorId: user.id,
      action: kind === "departed" ? "journey.departed" : "journey.arrived",
      entityType: "journey",
      entityId: id,
      summary:
        kind === "departed"
          ? `Departed ${trip} at ${formatTime(when)}`
          : `Arrived ${trip} at ${formatTime(when)}${speed !== null ? ` · average ${speed} km/h over ${distance!.km} km` : ""}`,
      data: { at: when.toISOString(), ...(speed !== null ? { averageSpeedKmh: speed, distanceKm: distance!.km, distanceSource: distance!.source, limitKmh: limit } : {}) },
    });
    if (newlyFast && departed && arrived) {
      // Kept short: no addresses or route in the text (it may later be forwarded to Telegram).
      const recipients = await safetyAlertRecipients(j.executiveId);
      await tx.notification.createMany({
        data: recipients.map((userId) => ({
          userId,
          kind: "journey.speed",
          severity: "critical" as const,
          title: `Fast trip: ${speed} km/h average`,
          body: `${j.executive.name}: ${distance!.km} km in ${formatDuration(minutesBetween(departed, arrived))} (limit ${limit} km/h). Please check with the driver.`,
          href: `/travel/${id}`,
        })),
      });
    }
  });
  if (kind === "departed") return fmt(t.savedLeft, { time: formatTime(when) });
  if (speed === null) return fmt(t.savedArrived, { time: formatTime(when) });
  return `${fmt(t.savedArrived, { time: formatTime(when) })} Average speed ${speed} km/h${newlyFast ? `, above the ${limit} km/h limit: the office has been alerted` : ""}.`;
}
