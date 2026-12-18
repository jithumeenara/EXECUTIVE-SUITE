"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertSeesProgramme } from "@/server/programme-privacy";
import { AuthorizationError, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { dateOnly, enumOf, errorState, formObject, optionalDate, optionalIstDateTime, optionalText, optionalUuid, phone, requiredText, uuid, zodErrors, type FormState } from "@/lib/forms";
import { DECISION_NOTE_MAX, INVITATION_CHANNELS, INVITATION_STATUS, INVITATION_STATUSES, INVITATION_TRANSITIONS } from "@/lib/invitations";

// Invitation register (office staff only). Every change is audited; the contact phone never goes
// into the audit log. Accepting does not create a programme by itself: the office opens the
// programme form from the invitation, so the clash check runs as for any new programme.

const InvitationSchema = z
  .object({
    id: optionalUuid,
    version: z.coerce.number().int().optional(),
    executiveId: uuid,
    receivedOn: dateOnly("Received on"),
    channel: enumOf(INVITATION_CHANNELS, "way it came"),
    reference: optionalText(60),
    fromName: requiredText("Invited by", 120),
    organisation: optionalText(160),
    contactPhone: phone,
    eventTitle: requiredText("Event", 200),
    eventStart: optionalIstDateTime("Starts"),
    eventEnd: optionalIstDateTime("Ends"),
    venueId: optionalUuid,
    place: optionalText(200),
    replyBy: optionalDate("Reply by"),
    notes: optionalText(2000),
  })
  .refine((v) => !v.eventEnd || v.eventStart, { path: ["eventStart"], message: "Enter the start time too." })
  .refine((v) => !v.eventEnd || !v.eventStart || v.eventEnd > v.eventStart, { path: ["eventEnd"], message: "The end must be after the start." })
  .refine((v) => !v.eventEnd || !v.eventStart || v.eventEnd.getTime() - v.eventStart.getTime() <= 24 * 3600_000, { path: ["eventEnd"], message: "An event can last at most 24 hours." });

export async function saveInvitation(_: FormState, formData: FormData): Promise<FormState> {
  let id: string;
  try {
    const user = await authorize(MANAGERS);
    const parsed = InvitationSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id: existingId, version, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    if (data.venueId && !(await prisma.venue.findUnique({ where: { id: data.venueId }, select: { id: true } }))) return { fieldErrors: { venueId: "Choose a valid venue." } };

    id = await prisma.$transaction(async (tx) => {
      if (existingId) {
        const before = await tx.eventInvitation.findUnique({ where: { id: existingId }, select: { executiveId: true, programmeId: true } });
        if (!before) throw new AuthorizationError("This invitation no longer exists.");
        await assertExecutiveVisible(user, before.executiveId);
        if (before.programmeId) await assertSeesProgramme(user, before.programmeId, tx);
        if (before.programmeId && before.executiveId !== data.executiveId) throw new AuthorizationError("A programme was made from this invitation, so it stays with the same executive.");
        const res = await tx.eventInvitation.updateMany({ where: { id: existingId, version: version ?? -1 }, data: { ...data, version: { increment: 1 } } });
        if (res.count === 0) throw new AuthorizationError("Someone else changed this invitation while you were editing. Reload the page and try again.");
        await audit(tx, { actorId: user.id, action: "invitation.update", entityType: "invitation", entityId: existingId, summary: `Updated the invitation “${data.eventTitle}”` });
        return existingId;
      }
      const inv = await tx.eventInvitation.create({ data: { ...data, createdById: user.id } });
      await audit(tx, { actorId: user.id, action: "invitation.create", entityType: "invitation", entityId: inv.id, summary: `Registered an invitation: “${data.eventTitle}” from ${data.organisation ?? data.fromName}` });
      return inv.id;
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/invitations/${id}`);
}

const StatusSchema = z.object({
  id: uuid,
  status: enumOf(INVITATION_STATUSES, "status"),
  note: optionalText(DECISION_NOTE_MAX),
});

/** Under consideration / accepted / declined (with an optional note for the register). */
export async function setInvitationStatus(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = StatusSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, status, note } = parsed.data;
    const inv = await prisma.eventInvitation.findUnique({ where: { id }, select: { executiveId: true, status: true, programmeId: true, eventTitle: true, version: true } });
    if (!inv) return { error: "This invitation no longer exists." };
    await assertExecutiveVisible(user, inv.executiveId);
    if (inv.programmeId) await assertSeesProgramme(user, inv.programmeId);
    if (!INVITATION_TRANSITIONS[inv.status].includes(status)) return { error: `It is already ${INVITATION_STATUS[inv.status].label.toLowerCase()}.` };
    if (inv.programmeId && status !== "ACCEPTED") return { error: "A programme was made from this invitation. Cancel or postpone the programme instead." };
    await prisma.$transaction(async (tx) => {
      const decided = status === "ACCEPTED" || status === "DECLINED";
      const res = await tx.eventInvitation.updateMany({
        where: { id, version: inv.version },
        // A new decision needs a new reply to the organisers.
        data: { status, decisionNote: note ?? null, decidedAt: decided ? new Date() : null, repliedAt: null, version: { increment: 1 } },
      });
      if (res.count === 0) throw new AuthorizationError("Someone else changed this invitation just now. Reload the page and try again.");
      await audit(tx, {
        actorId: user.id,
        action: "invitation.status",
        entityType: "invitation",
        entityId: id,
        summary: `${INVITATION_STATUS[status].label}: “${inv.eventTitle}”${note ? `. Note: ${note}` : ""}`,
      });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

/** Records that the acceptance or regret was sent to the organisers (or undoes that). */
export async function markInvitationReplied(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const sent = formData.get("sent") === "1";
  const inv = await prisma.eventInvitation.findUnique({ where: { id }, select: { executiveId: true, status: true, eventTitle: true, programmeId: true } });
  if (!inv) throw new AuthorizationError("This invitation no longer exists.");
  await assertExecutiveVisible(user, inv.executiveId);
  if (inv.programmeId) await assertSeesProgramme(user, inv.programmeId);
  if (sent && inv.status !== "ACCEPTED" && inv.status !== "DECLINED") throw new AuthorizationError("Accept or decline it first.");
  await prisma.$transaction(async (tx) => {
    await tx.eventInvitation.update({ where: { id }, data: { repliedAt: sent ? new Date() : null, version: { increment: 1 } } });
    await audit(tx, { actorId: user.id, action: "invitation.reply", entityType: "invitation", entityId: id, summary: sent ? `Reply sent to the organisers of “${inv.eventTitle}”` : `Reply to “${inv.eventTitle}” marked as not sent` });
  });
  revalidatePath("/", "layout");
}

export async function deleteInvitation(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const inv = await prisma.eventInvitation.findUnique({ where: { id }, select: { executiveId: true, eventTitle: true, programmeId: true } });
  if (!inv) throw new AuthorizationError("This invitation no longer exists.");
  await assertExecutiveVisible(user, inv.executiveId);
  if (inv.programmeId) throw new AuthorizationError("A programme was made from this invitation, so it stays in the register.");
  await prisma.$transaction(async (tx) => {
    await tx.eventInvitation.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "invitation.delete", entityType: "invitation", entityId: id, summary: `Deleted the invitation “${inv.eventTitle}”` });
  });
  revalidatePath("/", "layout");
  redirect("/invitations");
}
