"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { enumOf, errorState, formObject, istDateTime, optionalText, optionalUuid, phone, requiredText, uuid, zodErrors, type FormState } from "@/lib/forms";
import { EXECUTIVE_TRANSITIONS, PROGRAMME_STATUS, PROGRAMME_STATUSES, PROGRAMME_TRANSITIONS } from "@/lib/labels";
import { addMinutes, formatTime } from "@/lib/time";

const ProgrammeSchema = z
  .object({
    id: z.string().optional(),
    version: z.coerce.number().int().optional(),
    executiveId: uuid,
    title: requiredText("Title", 200),
    venueId: optionalUuid,
    officialStart: istDateTime("Start"),
    officialEnd: istDateTime("End"),
    status: enumOf(PROGRAMME_STATUSES, "status").optional(),
    organiserName: optionalText(120),
    organiserPhone: phone,
    description: optionalText(4000),
    notes: optionalText(4000),
  })
  .refine((v) => v.officialEnd > v.officialStart, { path: ["officialEnd"], message: "End must be after the start." })
  .refine((v) => v.officialEnd.getTime() - v.officialStart.getTime() <= 24 * 3600_000, { path: ["officialEnd"], message: "A programme can last at most 24 hours." });

export async function saveProgramme(_: FormState, formData: FormData): Promise<FormState> {
  let id: string;
  try {
    const user = await authorize(MANAGERS);
    const parsed = ProgrammeSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id: existingId, version, status, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    if (existingId) {
      // The programme being edited must also belong to an executive this user may see.
      const before = await prisma.programme.findUnique({ where: { id: existingId }, select: { executiveId: true } });
      if (!before) return { error: "This programme no longer exists." };
      await assertExecutiveVisible(user, before.executiveId);
    }
    if (data.venueId && !(await prisma.venue.findUnique({ where: { id: data.venueId }, select: { id: true } }))) {
      return { error: "Choose a valid venue.", fieldErrors: { venueId: "Choose a valid venue." } };
    }

    id = await prisma.$transaction(async (tx) => {
      if (existingId) {
        // Optimistic locking: only update if nobody else changed it since the form was opened.
        const res = await tx.programme.updateMany({
          where: { id: existingId, version: version ?? -1 },
          data: { ...data, updatedById: user.id, version: { increment: 1 } },
        });
        if (res.count === 0) throw new AuthorizationError("Someone else changed this programme while you were editing. Reload the page and try again.");
        await audit(tx, { actorId: user.id, action: "programme.update", entityType: "programme", entityId: existingId, summary: `Updated “${data.title}”`, data: { officialStart: data.officialStart.toISOString(), officialEnd: data.officialEnd.toISOString(), venueId: data.venueId } });
        return existingId;
      }
      const initial = status ?? "PLANNED";
      const p = await tx.programme.create({ data: { ...data, status: initial, createdById: user.id, updatedById: user.id } });
      await tx.programmeStatusEvent.create({ data: { programmeId: p.id, fromStatus: null, toStatus: initial, actorId: user.id, note: "Created" } });
      await audit(tx, { actorId: user.id, action: "programme.create", entityType: "programme", entityId: p.id, summary: `Created “${data.title}”` });
      return p.id;
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/programmes/${id}`);
}

const StatusSchema = z.object({
  id: uuid,
  to: enumOf(PROGRAMME_STATUSES, "status"),
  note: optionalText(500),
});

export async function changeProgrammeStatus(formData: FormData) {
  const user = await authorize();
  const { id, to, note } = StatusSchema.parse(formObject(formData));
  const p = await prisma.programme.findUnique({ where: { id } });
  if (!p) throw new AuthorizationError("This programme no longer exists.");
  await assertExecutiveVisible(user, p.executiveId);
  if (!PROGRAMME_TRANSITIONS[p.status].includes(to)) throw new AuthorizationError(`Cannot change from ${PROGRAMME_STATUS[p.status].label} to ${PROGRAMME_STATUS[to].label}.`);
  if (user.role === "executive" && !EXECUTIVE_TRANSITIONS.includes(to)) throw new AuthorizationError();

  await prisma.$transaction(async (tx) => {
    const res = await tx.programme.updateMany({ where: { id, status: p.status }, data: { status: to, updatedById: user.id, version: { increment: 1 } } });
    if (res.count === 0) return; // someone changed it at the same moment: keep theirs
    await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: to, note, actorId: user.id } });
    await audit(tx, { actorId: user.id, action: "programme.status", entityType: "programme", entityId: id, summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → ${PROGRAMME_STATUS[to].label}` });
  });
  revalidatePath("/", "layout");
}

/**
 * Dashboard follow-up: a programme whose time has passed was never marked ongoing.
 * Records that it took place (→ Ongoing → Completed) in one step. Official times stay unchanged.
 */
export async function confirmProgrammeHeld(formData: FormData) {
  const user = await authorize();
  const id = uuid.parse(formData.get("id"));
  const p = await prisma.programme.findUnique({ where: { id } });
  if (!p) throw new AuthorizationError("This programme no longer exists.");
  await assertExecutiveVisible(user, p.executiveId);
  if (!["PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status)) throw new AuthorizationError(`It is already marked ${PROGRAMME_STATUS[p.status].label}.`);
  const end = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  if (end > new Date()) throw new AuthorizationError("This programme has not ended yet.");
  await prisma.$transaction(async (tx) => {
    const res = await tx.programme.updateMany({ where: { id, status: p.status }, data: { status: "COMPLETED", updatedById: user.id, version: { increment: 1 } } });
    if (res.count === 0) return; // someone changed it at the same moment: keep theirs
    await tx.programmeStatusEvent.createMany({
      data: [
        { programmeId: id, fromStatus: p.status, toStatus: "ONGOING", actorId: user.id, note: "Confirmed afterwards from the dashboard" },
        { programmeId: id, fromStatus: "ONGOING", toStatus: "COMPLETED", actorId: user.id, note: "Confirmed afterwards from the dashboard" },
      ],
    });
    await audit(tx, { actorId: user.id, action: "programme.status", entityType: "programme", entityId: id, summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → Completed (took place)` });
  });
  revalidatePath("/", "layout");
}

const ExtendSchema = z.object({ id: uuid, minutes: z.coerce.number().int().min(5).max(600) });

/** Record that a programme will run over. Official times stay unchanged; expected end moves. */
export async function extendProgramme(formData: FormData) {
  const user = await authorize();
  const { id, minutes } = ExtendSchema.parse(formObject(formData));
  const p = await prisma.programme.findUnique({ where: { id } });
  if (!p) throw new AuthorizationError("This programme no longer exists.");
  await assertExecutiveVisible(user, p.executiveId);
  if (p.status === "COMPLETED" || p.status === "CANCELLED") throw new AuthorizationError("This programme has already finished.");
  const base = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  const expectedEnd = addMinutes(base, minutes);
  await prisma.$transaction(async (tx) => {
    await tx.programme.update({ where: { id }, data: { expectedEnd, updatedById: user.id, version: { increment: 1 } } });
    await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: p.status, actorId: user.id, note: `Running over: +${minutes} min, expected end ${formatTime(expectedEnd)}` } });
    await audit(tx, { actorId: user.id, action: "programme.extend", entityType: "programme", entityId: id, summary: `“${p.title}” extended by ${minutes} min (expected end ${formatTime(expectedEnd)})` });
  });
  revalidatePath("/", "layout");
}

export async function clearExtension(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const p = await prisma.programme.findUnique({ where: { id } });
  if (!p) return;
  await assertExecutiveVisible(user, p.executiveId);
  await prisma.$transaction(async (tx) => {
    await tx.programme.update({ where: { id }, data: { expectedEnd: null, updatedById: user.id, version: { increment: 1 } } });
    await audit(tx, { actorId: user.id, action: "programme.extend.clear", entityType: "programme", entityId: id, summary: `“${p.title}”: expected end reset to official end` });
  });
  revalidatePath("/", "layout");
}

export async function deleteProgramme(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const owner = await prisma.programme.findUnique({ where: { id }, select: { executiveId: true } });
  if (!owner) throw new AuthorizationError("This programme no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  await prisma.$transaction(async (tx) => {
    const p = await tx.programme.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "programme.delete", entityType: "programme", entityId: id, summary: `Deleted “${p.title}” (${p.officialStart.toISOString()})` });
  });
  revalidatePath("/", "layout");
  redirect("/programmes");
}
