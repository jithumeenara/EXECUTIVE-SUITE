"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, assertExecutiveVisible, authorize, type CurrentUser } from "@/lib/authz";
import { errorState, formObject, optionalIstDateTime, optionalText, uuid, type FormState } from "@/lib/forms";
import { formatBytes } from "@/lib/attachment-rules";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import { MAX_LEG_DELAY, recordLegArrived, setLegDelay, type LegActor } from "@/server/leg-status";
import { assertSeesJourney } from "@/server/programme-privacy";
import { UploadRejected, prepareUpload, removeStoredFile, storeFile } from "@/server/attachments";

// A leg on the trip page: how late it runs, that it arrived, and its tickets. Office only (Global
// Admin, Admin, PA), for executives they see. Staff logins never see tickets: they carry booking numbers.

const TICKETS_PER_LEG = 5;

const office = (user: CurrentUser): LegActor => ({ id: user.id, name: user.name, channel: "web", check: async (executiveId, journeyId) => {
    await assertExecutiveVisible(user, executiveId);
    // A trip to or from a private programme this person was not given is not theirs to change.
    await assertSeesJourney(user, journeyId);
  },
});

const DelaySchema = z.object({ id: uuid, minutes: z.coerce.number().int().min(0).max(MAX_LEG_DELAY), was: z.coerce.number().int().min(0).max(MAX_LEG_DELAY), note: optionalText(200) });

export async function saveLegDelay(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).trip;
    const parsed = DelaySchema.safeParse(formObject(formData));
    if (!parsed.success) return { error: t.errors.minutes, fieldErrors: { minutes: t.errors.minutes } };
    const r = await setLegDelay(office(user), parsed.data.id, parsed.data.minutes, parsed.data.was, parsed.data.note ?? null);
    revalidatePath("/", "layout");
    return r === "stale" ? { error: t.errors.stale } : { ok: true, message: t.saved.delay };
  } catch (err) {
    return errorState(err);
  }
}

const ArrivedSchema = z.object({ id: uuid, at: optionalIstDateTime("Time") });

export async function saveLegArrived(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = ArrivedSchema.safeParse(formObject(formData));
    if (!parsed.success) return errorState(new AuthorizationError("Enter a valid date and time."));
    const r = await recordLegArrived(office(user), parsed.data.id, parsed.data.at ?? null);
    revalidatePath("/", "layout");
    return { ok: true, message: fmt((await getDictionary()).trip.saved.arrived, { time: formatTime(r.arrivedAt) }) };
  } catch (err) {
    return errorState(err);
  }
}

export async function uploadTicket(_: FormState, formData: FormData): Promise<FormState> {
  let storedKey: string | null = null;
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).trip;
    const segmentId = uuid.parse(formData.get("segmentId"));
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: t.errors.noFile, fieldErrors: { file: t.errors.noFile } };
    const leg = await prisma.segmentTicket.count({ where: { segmentId } }).then(async (count) => ({ count, s: await prisma.journeySegment.findUnique({ where: { id: segmentId }, select: { journeyId: true, toPlace: true, journey: { select: { executiveId: true } } } }) }));
    if (!leg.s) return { error: t.errors.gone };
    await assertExecutiveVisible(user, leg.s.journey.executiveId);
    await assertSeesJourney(user, leg.s.journeyId);
    if (leg.count >= TICKETS_PER_LEG) return { error: fmt(t.errors.tooMany, { n: TICKETS_PER_LEG }) };
    const prepared = await prepareUpload(file);
    storedKey = await storeFile(prepared);
    const key = storedKey;
    const s = leg.s;
    await prisma.$transaction(async (tx) => {
      // Counted again inside: two uploads at the same moment must not pass the limit together.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tickets:${segmentId}`}, 0))`;
      if ((await tx.segmentTicket.count({ where: { segmentId } })) >= TICKETS_PER_LEG) throw new AuthorizationError(fmt(t.errors.tooMany, { n: TICKETS_PER_LEG }));
      const ticket = await tx.segmentTicket.create({ data: { segmentId, fileName: prepared.fileName, contentType: prepared.contentType, sizeBytes: prepared.bytes.length, sha256: prepared.sha256, storageKey: key, uploadedById: user.id } });
      await audit(tx, { actorId: user.id, action: "ticket.upload", entityType: "journey", entityId: s.journeyId, summary: `Added ticket “${prepared.fileName}” (${formatBytes(prepared.bytes.length)}) to the leg to ${s.toPlace}`, data: { ticketId: ticket.id, sha256: prepared.sha256 } });
    });
    storedKey = null;
    revalidatePath("/", "layout");
    return { ok: true, message: fmt(t.saved.ticket, { name: prepared.fileName }) };
  } catch (err) {
    if (storedKey) await removeStoredFile(storedKey);
    if (err instanceof UploadRejected) return { error: err.message, fieldErrors: { file: err.message } };
    return errorState(err);
  }
}

export async function deleteTicket(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const id = uuid.parse(formData.get("id"));
    const ticket = await prisma.segmentTicket.findUnique({ where: { id }, include: { segment: { select: { journeyId: true, toPlace: true, journey: { select: { executiveId: true } } } } } });
    if (!ticket) {
      revalidatePath("/", "layout");
      return { ok: true };
    }
    await assertExecutiveVisible(user, ticket.segment.journey.executiveId);
    await assertSeesJourney(user, ticket.segment.journeyId);
    const gone = await prisma.$transaction(async (tx) => {
      const res = await tx.segmentTicket.deleteMany({ where: { id } });
      if (res.count) await audit(tx, { actorId: user.id, action: "ticket.delete", entityType: "journey", entityId: ticket.segment.journeyId, summary: `Removed ticket “${ticket.fileName}” from the leg to ${ticket.segment.toPlace}`, data: { ticketId: id, sha256: ticket.sha256 } });
      return res.count > 0;
    });
    // The file goes only after the row is gone.
    if (gone) await removeStoredFile(ticket.storageKey);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return errorState(err);
  }
}
