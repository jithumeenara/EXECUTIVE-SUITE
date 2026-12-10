"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { pickupCard, type PickupCardInput } from "@/lib/pickup-card";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { enumOf, errorState, formObject, istDateTime, optionalText, optionalUuid, phone, requiredText, uuid, zodErrors, type FormState } from "@/lib/forms";
import { JOURNEY_STATUSES, PICKUP_STATUSES, PICKUP_STATUS, TRAVEL_MODES } from "@/lib/labels";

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
};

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
      if (firstSegment?.mode) {
        await tx.journeySegment.create({
          data: {
            ...firstSegment,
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
  const owner = await prisma.journey.findUnique({ where: { id: id }, select: { executiveId: true } });
  if (!owner) throw new AuthorizationError("This journey no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  await prisma.$transaction(async (tx) => {
    const j = await tx.journey.update({ where: { id }, data: { status } });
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
    const { id, ...data } = parsed.data;
    journeyId = data.journeyId;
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
  await tx.notification.create({ data: { userId: execUserId, kind: "pickup.driver_arrived", severity: "warning", title: card.title, body: card.body, href: `/travel/${s.journeyId}` } });
  await audit(tx, { actorId, action: resend ? "pickup.card.resend" : "pickup.card.send", entityType: "journey", entityId: s.journeyId, summary: `Pickup card ${resend ? "sent again" : "sent"} to the executive` });
}
