"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, EVERYONE, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { extendProgrammeBy, recordProgrammeHeld, setProgrammeStatus } from "@/server/programme-status";
import { enumOf, errorState, formObject, istDateTime, optionalText, optionalUuid, requiredText, uuid, zodErrors, type FormState } from "@/lib/forms";
import { PROGRAMME_STATUS, PROGRAMME_STATUSES, PROGRAMME_TRANSITIONS, type ProgrammeStatusValue } from "@/lib/labels";
import { ATTACHMENTS_PER_PROGRAMME, formatBytes } from "@/lib/attachment-rules";
import { UploadRejected, prepareUpload, removeStoredFile, storeFile } from "@/server/attachments";
import { checkProgrammeSlot } from "@/server/day-plan";
import { MAX_REASON, MIN_REASON, fromStored, isProtected, sameOfficial, toStored, type OfficialFields } from "@/lib/change-requests";
import { approverIds, isScheduleApprover } from "@/server/change-requests";
import { readContacts } from "@/lib/programme-contacts";
import { replaceContacts } from "@/server/programme-contacts";
import { alertScheduleChange } from "@/server/schedule-alerts";
import { ON_SCHEDULE } from "@/lib/schedule-alerts";
import { tooEarly } from "@/lib/programme-timing";
import { formatTime, todayKey } from "@/lib/time";
import { quickSlot } from "@/lib/quick-add";
import { inLanguage } from "@/lib/form-words";
import { issueText } from "@/lib/issue-text";
import { fmt } from "@/i18n";
import { signedName } from "@/lib/hidden-admin";
import { en } from "@/i18n/dictionaries/en";
import { getDictionary, getLocale } from "@/i18n/server";
import { fieldChanges, type FieldChange } from "@/lib/programme-changes";
import { changeText, slotText, type SlotChange } from "@/lib/slot-text";
import { notify } from "@/server/notices";
import { PROGRAMME_KINDS } from "@/lib/programme-kind";
import { choosesPeople, isPrivacy } from "@/lib/programme-privacy";
import { assertSeesProgramme, pageViewer, whoSees } from "@/server/programme-privacy";

/** A new programme starts as a draft, planned or confirmed; other statuses come from the status table. */
const CREATE_STATUSES = ["DRAFT", "PLANNED", "CONFIRMED"] as const;

const ProgrammeSchema = z
  .object({
    id: z.string().optional(),
    version: z.coerce.number().int().optional(),
    executiveId: uuid,
    title: requiredText("Title", 200).refine((v) => !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(v), "Use letters, numbers and punctuation only (no line breaks)."),
    venueId: optionalUuid,
    officialStart: istDateTime("Start"),
    officialEnd: istDateTime("End"),
    /** Only on create; an update never changes the status (status buttons do that). */
    status: enumOf(CREATE_STATUSES, "status").optional(),
    /** Official, or a personal function: a missed one becomes a task for the Primary PA. */
    kind: enumOf(PROGRAMME_KINDS, "kind").optional(),
    description: optionalText(4000),
    notes: optionalText(4000),
    invitationId: optionalUuid,
  })
  .refine((v) => v.officialEnd > v.officialStart, { path: ["officialEnd"], message: "End must be after the start." })
  .refine((v) => v.officialEnd.getTime() - v.officialStart.getTime() <= 24 * 3600_000, { path: ["officialEnd"], message: "A programme can last at most 24 hours." });

export async function saveProgramme(_: FormState, formData: FormData): Promise<FormState> {
  const saved = await save(formData);
  if (typeof saved !== "string") return saved;
  redirect(`/programmes/${saved}`);
}

/**
 * The "Add programme" popup: title, place, day, start and length. It goes through the same save as the
 * full form (who may, clash check, alerts, audit). Never on a day that has passed. The same title at
 * the same time is added once, however often the request arrives.
 */
export async function quickAddProgramme(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).quickAdd;
    const field = (name: string) => String(formData.get(name) ?? "").trim();
    const slot = quickSlot(field("date"), field("time"), Number(field("minutes")));
    const fieldErrors: Record<string, string> = {};
    if (!field("title")) fieldErrors.title = t.needTitle;
    if (!slot) fieldErrors.time = t.needTime;
    else if (field("date") < todayKey()) fieldErrors.date = t.past;
    if (!slot || Object.keys(fieldErrors).length > 0) return { error: Object.values(fieldErrors)[0], fieldErrors };
    const executiveId = uuid.safeParse(field("executiveId"));
    if (!executiveId.success) return { error: "Choose a valid executive." };
    await assertExecutiveVisible(user, executiveId.data);

    const full = new FormData();
    full.set("executiveId", executiveId.data);
    full.set("title", field("title"));
    full.set("venueId", field("venueId"));
    full.set("officialStart", slot.start);
    full.set("officialEnd", slot.end);
    full.set("status", "PLANNED");
    full.set("kind", field("kind") || "OFFICIAL");
    full.set("conflictAck", field("conflictAck"));
    full.set("conflictReason", field("conflictReason"));
    const saved = await save(full, true);
    if (typeof saved === "string") return { ok: true };
    return saved.fieldErrors?.conflictReason ? { error: t.needReason, fieldErrors: { conflictReason: t.needReason } } : saved;
  } catch (err) {
    return errorState(err);
  }
}

/** The very same programme, already on the schedule. Another length or place, or a draft, is not a repeat. */
const alreadyAdded = (tx: Pick<typeof prisma, "programme">, { executiveId, title, officialStart, officialEnd, venueId }: { executiveId: string; title: string; officialStart: Date; officialEnd: Date; venueId: string | null }) =>
  tx.programme.findFirst({ where: { executiveId, title, officialStart, officialEnd, venueId, status: { notIn: ["DRAFT", "CANCELLED", "POSTPONED"] } }, select: { id: true } });

/** Saves a new or changed programme; the id, or what is wrong, in the person's language. */
async function save(formData: FormData, once = false): Promise<FormState | string> {
  const saved = await store(formData, once);
  return typeof saved === "string" ? saved : inLanguage(saved, en.programmeForm.errors, (await getDictionary()).programmeForm.errors);
}

/** `once`: a repeat of the same new one adds nothing. */
async function store(formData: FormData, once: boolean): Promise<FormState | string> {
  let id: string;
  let storedKey: string | null = null;
  try {
    const user = await authorize(MANAGERS);
    const parsed = ProgrammeSchema.safeParse(formObject(formData));
    const contactsRead = readContacts(formData);
    // Both sets of errors at once, so nobody has to submit twice.
    if (!parsed.success || "fieldErrors" in contactsRead) {
      const base = parsed.success ? { error: "Check the contact details.", fieldErrors: {} } : zodErrors(parsed.error);
      return { ...base, fieldErrors: { ...base.fieldErrors, ...("fieldErrors" in contactsRead ? contactsRead.fieldErrors : {}) } };
    }
    const { contacts } = contactsRead;
    const { id: existingId, version, status, invitationId, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    // A notice can come with a new programme (more files are added on the programme page).
    const noticeFile = existingId ? null : formData.get("notice");
    const withNotice = noticeFile instanceof File && noticeFile.size > 0 ? noticeFile : null;
    let timeOrPlaceChanged = true;
    let timesChanged = false;
    // The clash check is skipped only for a draft: the stored status on update, the chosen one on create.
    let draft = !existingId && status === "DRAFT";
    let approval: { reason: string; before: OfficialFields } | null = null;
    let previous: (OfficialFields & { executiveId: string; status: ProgrammeStatusValue }) | null = null;
    // What the history shows as "from … to …" (src/lib/programme-changes.ts).
    let oldValues: Parameters<typeof fieldChanges>[0] | null = null;
    if (existingId) {
      // The programme being edited must also belong to an executive this user may see.
      const before = await prisma.programme.findUnique({
        where: { id: existingId },
        select: { executiveId: true, officialStart: true, officialEnd: true, venueId: true, status: true, title: true, description: true, notes: true, venue: { select: { name: true } }, executive: { select: { name: true } } },
      });
      if (!before) return { error: "This programme no longer exists." };
      await assertExecutiveVisible(user, before.executiveId);
      await assertSeesProgramme(user, existingId);
      timeOrPlaceChanged =
        before.executiveId !== data.executiveId ||
        before.venueId !== data.venueId ||
        before.officialStart.getTime() !== data.officialStart.getTime() ||
        before.officialEnd.getTime() !== data.officialEnd.getTime();
      timesChanged = before.officialStart.getTime() !== data.officialStart.getTime() || before.officialEnd.getTime() !== data.officialEnd.getTime();
      draft = before.status === "DRAFT";
      previous = { officialStart: before.officialStart, officialEnd: before.officialEnd, venueId: before.venueId, executiveId: before.executiveId, status: before.status };
      oldValues = { title: before.title, officialStart: before.officialStart, officialEnd: before.officialEnd, venue: before.venue?.name ?? null, executive: before.executive.name, description: before.description, notes: before.notes };
      // En route, started or completed is a record of what happened: it cannot be moved to a day
      // that has not come yet (src/lib/programme-timing.ts). Corrections within the day are fine.
      if (timesChanged && tooEarly(before.status, data.officialStart)) {
        const t = await getDictionary();
        const label = (await getLocale()) === "en" ? PROGRAMME_STATUS[before.status].label.toLowerCase() : t.status[before.status];
        return {
          error: fmt(t.programmeForm.errors.already, { status: label }),
          fieldErrors: { officialStart: "Keep it on a day that has come." },
        };
      }
      // A confirmed programme's time and venue change only with approval (src/lib/change-requests.ts).
      if (timeOrPlaceChanged && isProtected(before.status) && !(await isScheduleApprover(user, before.executiveId))) {
        if (before.executiveId !== data.executiveId) {
          return { error: "A confirmed programme stays with its executive. Ask the Primary PA or Lead PA to move it.", fieldErrors: { executiveId: "Ask the Primary PA or Lead PA to change this." } };
        }
        const reason = String(formData.get("changeReason") ?? "").trim().slice(0, MAX_REASON);
        if (reason.length < MIN_REASON) {
          return {
            error: "This programme is confirmed, so a new time or venue needs approval. Say why it should change.",
            fieldErrors: { changeReason: `Give a reason (at least ${MIN_REASON} characters).` },
          };
        }
        approval = { reason, before: { officialStart: before.officialStart, officialEnd: before.officialEnd, venueId: before.venueId } };
      }
    }
    if (data.venueId && !(await prisma.venue.findUnique({ where: { id: data.venueId }, select: { id: true } }))) {
      return { error: "Choose a valid venue.", fieldErrors: { venueId: "Choose a valid venue." } };
    }

    // Clash check (same engine as the form preview). A serious clash is allowed only on purpose,
    // with a reason that goes to the audit log. Times are never moved by the system.
    let override: { reason: string; clashes: string[] } | null = null;
    if (timeOrPlaceChanged && !draft) {
      const executive = await prisma.executive.findUnique({ where: { id: data.executiveId }, select: { id: true, defaultBufferMinutes: true } });
      if (!executive) return { error: "Choose a valid executive." };
      const check = await checkProgrammeSlot(executive, { id: existingId ?? null, title: data.title, start: data.officialStart, end: data.officialEnd, venueId: data.venueId }, await pageViewer(user));
      const critical = check.issues.filter((i) => i.severity === "critical");
      const clashes = critical.map((i) => i.message); // English: kept in the audit log
      if (clashes.length > 0) {
        // A repeat clashes with its own first copy: that is no clash, it is already there.
        const same = once ? await alreadyAdded(prisma, data) : null;
        if (same) {
          revalidatePath("/", "layout");
          return same.id;
        }
        const reason = String(formData.get("conflictReason") ?? "").trim().slice(0, 300);
        if (formData.get("conflictAck") !== "on" || reason.length < 5) {
          const locale = await getLocale();
          return {
            error: fmt((await getDictionary()).programmeForm.errors.clash, { clash: locale === "en" ? clashes[0] : issueText(critical[0], locale).title }),
            fieldErrors: { conflictReason: "Give a reason (at least 5 characters) to save anyway." },
          };
        }
        override = { reason, clashes };
      }
    }

    // The notice is checked and stored last, when nothing else can refuse the save; the file is
    // removed again below if the transaction fails.
    // Words for the schedule-change alert (worked out before the transaction: it reads venues).
    // Only programmes on the schedule are announced (not drafts, cancelled, postponed or completed ones).
    const announce = previous && timeOrPlaceChanged && !approval && ON_SCHEDULE.includes(previous.status) ? previous : null;
    const moved = announce && announce.executiveId === data.executiveId ? await describeChange(announce, { officialStart: data.officialStart, officialEnd: data.officialEnd, venueId: data.venueId }) : null;
    let changes: FieldChange[] = [];
    if (oldValues) {
      const [venue, executive] = await Promise.all([
        data.venueId ? prisma.venue.findUnique({ where: { id: data.venueId }, select: { name: true } }) : null,
        prisma.executive.findUnique({ where: { id: data.executiveId }, select: { name: true } }),
      ]);
      // With a pending approval the official time and venue stay as they are for now.
      changes = fieldChanges(oldValues, {
        title: data.title,
        officialStart: approval ? oldValues.officialStart : data.officialStart,
        officialEnd: approval ? oldValues.officialEnd : data.officialEnd,
        venue: approval ? oldValues.venue : (venue?.name ?? null),
        executive: executive?.name ?? null,
        description: data.description ?? null,
        notes: data.notes ?? null,
      });
    }
    const notice = withNotice ? await prepareUpload(withNotice) : null;
    if (notice) storedKey = await storeFile(notice);
    const noticeKey = storedKey;

    id = await prisma.$transaction(async (tx) => {
      if (existingId) {
        // Optimistic locking: only update if nobody else changed it since the form was opened.
        // With a pending approval the official fields stay as they are; everything else saves now.
        const saved = approval ? { ...data, ...approval.before } : data;
        const res = await tx.programme.updateMany({
          where: { id: existingId, version: version ?? -1 },
          // A new official time drops the old "running over" end, which belonged to the old slot.
          data: { ...saved, ...(timesChanged && !approval ? { expectedEnd: null } : {}), updatedById: user.id, version: { increment: 1 } },
        });
        if (res.count === 0) throw new AuthorizationError("Someone else changed this programme while you were editing. Reload the page and try again.");
        const contactChange = await replaceContacts(tx, existingId, contacts);
        if (approval) {
          const proposed: OfficialFields = { officialStart: data.officialStart, officialEnd: data.officialEnd, venueId: data.venueId };
          await tx.programmeChangeRequest.updateMany({
            where: { programmeId: existingId, kind: "RESCHEDULE", status: "PENDING" },
            data: { status: "WITHDRAWN", decidedById: user.id, decidedAt: new Date(), decisionNote: "Replaced by a newer request." },
          });
          const request = await tx.programmeChangeRequest.create({
            data: { programmeId: existingId, kind: "RESCHEDULE", before: { ...toStored(approval.before) }, proposed: { ...toStored(proposed) }, reason: approval.reason, clashes: override ? override.clashes : undefined, requestedById: user.id },
          });
          const change = (await describeChange(approval.before, proposed)) ?? {};
          const to = await whoSees(existingId, await approverIds(data.executiveId, tx, user.id), tx);
          const why = approval.reason;
          await notify(tx, to, {
            kind: "programme.change_request",
            severity: "warning",
            href: `/programmes/${existingId}`,
            say: (t, locale) => ({ title: fmt(t.messages.approval.change, { title: data.title }), body: fmt(t.messages.approval.changeBody, { name: signedName(user, t.common.anAdmin), change: changeText(change, t.messages.schedule, locale), reason: why }) }),
          });
          await audit(tx, { actorId: user.id, action: "programme.change.request", entityType: "programme", entityId: existingId, summary: `Asked to move “${data.title}” ${changeText(change, en.messages.schedule, "en")}. Reason: ${approval.reason}`, data: { requestId: request.id } });
        }
        if (announce && announce.executiveId !== data.executiveId) {
          // Moved to another executive: the old one hears it left their day, the new one that it arrived.
          await alertScheduleChange(tx, { executiveId: announce.executiveId, programmeId: null, about: existingId, title: data.title, starts: [announce.officialStart], say: (t, l) => ({ body: fmt(t.messages.schedule.movedOff, { slot: slotText(announce, l) }) }), actorId: user.id, always: isProtected(announce.status) });
          await alertScheduleChange(tx, { executiveId: data.executiveId, programmeId: existingId, title: data.title, starts: [data.officialStart], say: (t, l) => ({ body: fmt(t.messages.schedule.added, { slot: slotText(data, l) }) }), actorId: user.id, always: isProtected(announce.status) });
        } else if (announce && moved) {
          // A confirmed programme is always announced, the same as when the change goes through approval.
          await alertScheduleChange(tx, { executiveId: data.executiveId, programmeId: existingId, title: data.title, starts: [announce.officialStart, data.officialStart], say: (t, l) => ({ body: fmt(t.messages.schedule.moved, { change: changeText(moved, t.messages.schedule, l) }) }), actorId: user.id, always: isProtected(announce.status) });
        }
        await audit(tx, { actorId: user.id, action: "programme.update", entityType: "programme", entityId: existingId, summary: `Updated “${data.title}”${approval ? " (new time or venue sent for approval)" : ""}${override && !approval ? ` despite a clash: ${override.reason}` : ""}${contactChange.changed ? `; ${contactChange.summary}` : ""}`, data: { officialStart: saved.officialStart.toISOString(), officialEnd: saved.officialEnd.toISOString(), venueId: saved.venueId, contacts: contactChange.rows, changes: changes.map((c) => ({ field: c.field, before: c.before, after: c.after })), ...(override ? { clashOverride: override } : {}) } });
        return existingId;
      }
      const initial = status ?? "PLANNED";
      if (once) {
        // Two requests at the same moment: the second waits here and finds the first one's programme.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`programme:${data.executiveId}:${data.officialStart.toISOString()}:${data.title}`}, 0))`;
        const same = await alreadyAdded(tx, data);
        if (same) return same.id;
      }
      // An Admin may make it private from the start, so nobody else hears about it (people are chosen on its page).
      const pick = formData.get("privacy");
      const privacy = choosesPeople(user.role) && isPrivacy(pick) ? pick : "OPEN";
      const p = await tx.programme.create({ data: { ...data, status: initial, privacy, createdById: user.id, updatedById: user.id } });
      await tx.programmeStatusEvent.create({ data: { programmeId: p.id, fromStatus: null, toStatus: initial, actorId: user.id, note: "Created" } });
      const contactChange = await replaceContacts(tx, p.id, contacts);
      if (initial !== "DRAFT") {
        await alertScheduleChange(tx, { executiveId: data.executiveId, programmeId: p.id, title: data.title, starts: [data.officialStart], say: (t, l) => ({ body: fmt(t.messages.schedule.added, { slot: slotText(data, l) }) }), actorId: user.id, severity: "info" });
      }
      if (notice && noticeKey) {
        const a = await tx.programmeAttachment.create({
          data: { programmeId: p.id, fileName: notice.fileName, contentType: notice.contentType, sizeBytes: notice.bytes.length, sha256: notice.sha256, storageKey: noticeKey, uploadedById: user.id },
        });
        await audit(tx, {
          actorId: user.id,
          action: "attachment.upload",
          entityType: "programme",
          entityId: p.id,
          summary: `Attached “${notice.fileName}” (${formatBytes(notice.bytes.length)}) to “${data.title}”`,
          data: { attachmentId: a.id, sha256: notice.sha256, contentType: notice.contentType },
        });
      }
      if (invitationId) {
        // Made from an accepted invitation of the same executive that has no programme yet.
        const linked = await tx.eventInvitation.updateMany({
          where: { id: invitationId, executiveId: data.executiveId, status: "ACCEPTED", programmeId: null },
          data: { programmeId: p.id, version: { increment: 1 } },
        });
        if (linked.count === 0) throw new AuthorizationError("This invitation is not accepted, belongs to another executive or is already on the schedule.");
        await audit(tx, { actorId: user.id, action: "invitation.programme", entityType: "invitation", entityId: invitationId, summary: "Added to the schedule" });
      }
      await audit(tx, { actorId: user.id, action: "programme.create", entityType: "programme", entityId: p.id, summary: `Created “${data.title}”${privacy !== "OPEN" ? ` (${privacy === "BUSY" ? "Busy for others" : "hidden from others"})` : ""}${override ? ` despite a clash: ${override.reason}` : ""}`, data: { privacy, contacts: contactChange.rows, ...(override ? { clashOverride: override } : {}) } });
      return p.id;
    });
    storedKey = null;
  } catch (err) {
    if (storedKey) await removeStoredFile(storedKey);
    if (err instanceof UploadRejected) return { error: err.message, fieldErrors: { notice: err.message } };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return id;
}

const StatusSchema = z.object({
  id: uuid,
  to: enumOf(PROGRAMME_STATUSES, "status"),
  note: optionalText(500),
});

export async function changeProgrammeStatus(_: FormState, formData: FormData): Promise<FormState> {
  try {
    // Staff logins too: setProgrammeStatus checks markProgrammes and their range.
    const user = await authorize(EVERYONE);
    const parsed = StatusSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, to, note } = parsed.data;
    const out = await setProgrammeStatus(user, id, to, { note });
    if (out.result === "unchanged") return { error: `Not changed: it is now ${PROGRAMME_STATUS[out.current].label.toLowerCase()}. Reload the page.` };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const PostponeSchema = z.object({
  id: uuid,
  reason: z.string().trim().min(MIN_REASON, `Give a reason (at least ${MIN_REASON} characters).`).max(MAX_REASON, `Use at most ${MAX_REASON} characters.`),
});

/** Postpone with a reason (a confirmed programme only by an approver; checked in setProgrammeStatus). */
export async function postponeProgramme(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = PostponeSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const out = await setProgrammeStatus(user, parsed.data.id, "POSTPONED", { note: parsed.data.reason });
    if (out.result === "unchanged") return { error: `It is already marked ${PROGRAMME_STATUS[out.current].label}.` };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Programme postponed." };
}

const ActivateSchema = z.object({
  id: uuid,
  to: enumOf(["PLANNED", "CONFIRMED"] as const, "status"),
  conflictReason: optionalText(300),
});

/** Back on the schedule despite a clash: needs "Save anyway" and a reason (recorded in the audit log). */
export async function activateProgramme(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = ActivateSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const ack = formData.get("conflictAck") === "on";
    const reason = parsed.data.conflictReason ?? "";
    if (!ack || reason.length < 5) return { error: "Tick “Save anyway” and give a reason (at least 5 characters).", fieldErrors: { conflictReason: "Give a reason (at least 5 characters)." } };
    const out = await setProgrammeStatus(user, parsed.data.id, parsed.data.to, { clashReason: reason });
    if (out.result === "unchanged") return { error: `It is already marked ${PROGRAMME_STATUS[out.current].label}.` };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

/**
 * Dashboard follow-up: a programme whose time has passed was never marked ongoing.
 * Records that it took place (→ Ongoing → Completed) in one step. Official times stay unchanged.
 */
export async function confirmProgrammeHeld(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(EVERYONE);
    const id = uuid.safeParse(formData.get("id"));
    if (!id.success) return { error: "This programme no longer exists." };
    const out = await recordProgrammeHeld(user, id.data);
    if (out.result === "unchanged") return { error: `It is already marked ${PROGRAMME_STATUS[out.current].label.toLowerCase()}.` };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** What moved, worded per language by changeText: "from Fri 11 Dec, 09:00–10:00 (1 h) to …, venue A → B". Null when nothing did. */
async function describeChange(before: OfficialFields, after: OfficialFields): Promise<SlotChange | null> {
  const timeChanged = before.officialStart.getTime() !== after.officialStart.getTime() || before.officialEnd.getTime() !== after.officialEnd.getTime();
  const c: SlotChange = timeChanged ? { slots: [before, after] } : {};
  if (before.venueId !== after.venueId) {
    const ids = [before.venueId, after.venueId].filter((v): v is string => Boolean(v));
    const venues = await prisma.venue.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const name = (id: string | null) => (id ? { name: venues.find((v) => v.id === id)?.name ?? null } : null);
    c.venues = [name(before.venueId), name(after.venueId)];
  }
  return c.slots || c.venues ? c : null;
}

const CancelSchema = z.object({
  id: uuid,
  reason: z.string().trim().min(MIN_REASON, `Give a reason (at least ${MIN_REASON} characters).`).max(MAX_REASON, `Use at most ${MAX_REASON} characters.`),
});

/**
 * Cancels a programme. A reason is always required. For a confirmed programme, a PA who is not the
 * Primary PA sends the cancellation for approval instead; nothing changes until it is approved.
 */
export async function cancelProgramme(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = CancelSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, reason } = parsed.data;
    const p = await prisma.programme.findUnique({ where: { id } });
    if (p) await assertSeesProgramme(user, p.id);
    if (!p) return { error: "This programme no longer exists." };
    await assertExecutiveVisible(user, p.executiveId);
    if (!PROGRAMME_TRANSITIONS[p.status].includes("CANCELLED")) return { error: `A ${PROGRAMME_STATUS[p.status].label.toLowerCase()} programme cannot be cancelled.` };

    if (isProtected(p.status) && !(await isScheduleApprover(user, p.executiveId))) {
      await prisma.$transaction(async (tx) => {
        await tx.programmeChangeRequest.updateMany({
          where: { programmeId: id, kind: "CANCEL", status: "PENDING" },
          data: { status: "WITHDRAWN", decidedById: user.id, decidedAt: new Date(), decisionNote: "Replaced by a newer request." },
        });
        const request = await tx.programmeChangeRequest.create({ data: { programmeId: id, kind: "CANCEL", before: { ...toStored(p) }, reason, requestedById: user.id } });
        const to = await whoSees(id, await approverIds(p.executiveId, tx, user.id), tx);
        await notify(tx, to, {
          kind: "programme.change_request",
          severity: "warning",
          href: `/programmes/${id}`,
          say: (t, locale) => ({ title: fmt(t.messages.approval.cancel, { title: p.title }), body: fmt(t.messages.approval.cancelBody, { name: signedName(user, t.common.anAdmin), slot: slotText(p, locale), reason }) }),
        });
        await audit(tx, { actorId: user.id, action: "programme.change.request", entityType: "programme", entityId: id, summary: `Asked to cancel “${p.title}”. Reason: ${reason}`, data: { requestId: request.id } });
      });
      revalidatePath("/", "layout");
      return { ok: true, message: "Sent for approval. The programme stays as it is until the Primary PA or Lead PA approves." };
    }

    await prisma.$transaction(async (tx) => {
      const res = await tx.programme.updateMany({ where: { id, status: p.status }, data: { status: "CANCELLED", updatedById: user.id, version: { increment: 1 } } });
      if (res.count === 0) throw new AuthorizationError("Someone changed this programme at the same moment. Reload the page and try again.");
      await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: "CANCELLED", note: reason, actorId: user.id } });
      await tx.programmeChangeRequest.updateMany({ where: { programmeId: id, status: "PENDING" }, data: { status: "WITHDRAWN", decidedById: user.id, decidedAt: new Date(), decisionNote: "The programme was cancelled." } });
      if (ON_SCHEDULE.includes(p.status)) {
        await alertScheduleChange(tx, { executiveId: p.executiveId, programmeId: id, title: p.title, starts: [p.officialStart], say: (t, l) => ({ body: fmt(t.messages.schedule.cancelled, { slot: slotText(p, l), reason }) }), actorId: user.id, severity: "critical", always: isProtected(p.status) });
      }
      await audit(tx, { actorId: user.id, action: "programme.status", entityType: "programme", entityId: id, summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → Cancelled. Reason: ${reason}` });
    });
    revalidatePath("/", "layout");
    return { ok: true, message: "Programme cancelled." };
  } catch (err) {
    return errorState(err);
  }
}

/** A reschedule is applied only while the programme has not started, finished or been cancelled. */
const RESCHEDULABLE: ProgrammeStatusValue[] = ["DRAFT", "PLANNED", "CONFIRMED", "POSTPONED"];

const DecisionSchema = z.object({ id: uuid, decision: z.enum(["approve", "reject"]), note: optionalText(MAX_REASON) });

/** The Primary PA, Lead PA or Global Admin approves or rejects a pending change. Approving applies it. */
export async function decideChangeRequest(_: FormState, formData: FormData): Promise<FormState> {
  let message: string;
  try {
    const user = await authorize(MANAGERS);
    const parsed = DecisionSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, decision, note } = parsed.data;
    const r = await prisma.programmeChangeRequest.findUnique({ where: { id }, include: { programme: true } });
    if (r) await assertSeesProgramme(user, r.programmeId);
    if (!r) return { error: "This request no longer exists." };
    const p = r.programme;
    await assertExecutiveVisible(user, p.executiveId);
    if (!(await isScheduleApprover(user, p.executiveId))) throw new AuthorizationError("Only the Primary PA or an admin can decide this.");
    if (r.status !== "PENDING") return { error: "This request has already been decided." };
    if (r.requestedById === user.id) return { error: "Someone else must decide your own request." };
    if (decision === "reject" && (!note || note.length < 3)) return { error: "Say why you reject it.", fieldErrors: { note: "Say why you reject it." } };

    const before = fromStored(r.before);
    const proposed = r.kind === "RESCHEDULE" ? fromStored(r.proposed) : null;
    if (decision === "approve") {
      if (!before || !sameOfficial(before, p)) return { error: "The programme has changed since this was asked. Reject it and ask for a new change." };
      if (r.kind === "RESCHEDULE" && !proposed) return { error: "This request is incomplete. Reject it and ask for a new change." };
      if (proposed?.venueId && !(await prisma.venue.findUnique({ where: { id: proposed.venueId }, select: { id: true } }))) return { error: "The proposed venue no longer exists. Reject it and ask for a new change." };
      if (r.kind === "CANCEL" && !PROGRAMME_TRANSITIONS[p.status].includes("CANCELLED")) return { error: `A ${PROGRAMME_STATUS[p.status].label.toLowerCase()} programme cannot be cancelled.` };
      if (r.kind === "RESCHEDULE" && !RESCHEDULABLE.includes(p.status)) return { error: `It is now ${PROGRAMME_STATUS[p.status].label.toLowerCase()}, so it can no longer be moved. Reject this request.` };
    }
    // The new slot is checked again now: the day may have changed since the request was made.
    let override: { reason: string; clashes: string[] } | null = null;
    if (decision === "approve" && proposed) {
      const executive = await prisma.executive.findUnique({ where: { id: p.executiveId }, select: { id: true, defaultBufferMinutes: true } });
      if (!executive) return { error: "This executive no longer exists." };
      const check = await checkProgrammeSlot(executive, { id: p.id, title: p.title, start: proposed.officialStart, end: proposed.officialEnd, venueId: proposed.venueId }, await pageViewer(user));
      const clashes = check.issues.filter((i) => i.severity === "critical").map((i) => i.message);
      if (clashes.length > 0) {
        if (!note || note.length < 5) return { error: `The new time clashes with the day's plan: ${clashes[0]} To approve anyway, write a note saying why.`, fieldErrors: { note: "Say why you approve despite the clash." } };
        override = { reason: note, clashes };
      }
    }
    const change = r.kind === "RESCHEDULE" && before && proposed ? await describeChange(before, proposed) : null;
    const changeEn = change ? changeText(change, en.messages.schedule, "en") : "";
    const what = r.kind === "CANCEL" ? "cancellation" : "change";

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.programmeChangeRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: decision === "approve" ? "APPROVED" : "REJECTED", decidedById: user.id, decidedAt: new Date(), decisionNote: note },
      });
      if (claimed.count === 0) throw new AuthorizationError("This request has already been decided.");
      if (decision === "approve") {
        if (r.kind === "RESCHEDULE") {
          const res = await tx.programme.updateMany({ where: { id: p.id, version: p.version }, data: { ...proposed!, ...(proposed!.officialStart.getTime() !== p.officialStart.getTime() || proposed!.officialEnd.getTime() !== p.officialEnd.getTime() ? { expectedEnd: null } : {}), updatedById: user.id, version: { increment: 1 } } });
          if (res.count === 0) throw new AuthorizationError("Someone changed this programme at the same moment. Reload the page and try again.");
        } else {
          const res = await tx.programme.updateMany({ where: { id: p.id, version: p.version }, data: { status: "CANCELLED", updatedById: user.id, version: { increment: 1 } } });
          if (res.count === 0) throw new AuthorizationError("Someone changed this programme at the same moment. Reload the page and try again.");
          await tx.programmeStatusEvent.create({ data: { programmeId: p.id, fromStatus: p.status, toStatus: "CANCELLED", note: r.reason, actorId: user.id } });
          await tx.programmeChangeRequest.updateMany({ where: { programmeId: p.id, status: "PENDING" }, data: { status: "WITHDRAWN", decidedById: user.id, decidedAt: new Date(), decisionNote: "The programme was cancelled." } });
        }
        // The executive and the PAs hear about every approved change to a confirmed programme
        // (the person who asked gets the decision below instead).
        await alertScheduleChange(tx, {
          executiveId: p.executiveId,
          programmeId: p.id,
          title: p.title,
          starts: [p.officialStart, proposed?.officialStart],
          say: (t, l) => ({ body: r.kind === "CANCEL" || !change ? fmt(t.messages.schedule.cancelled, { slot: slotText(p, l), reason: r.reason }) : fmt(t.messages.schedule.moved, { change: changeText(change, t.messages.schedule, l) }) }),
          actorId: user.id,
          severity: r.kind === "CANCEL" ? "critical" : "warning",
          skip: [r.requestedById],
          always: true,
        });
      }
      await notify(tx, [r.requestedById], {
        kind: "programme.change_decision",
        severity: decision === "approve" ? "info" : "warning",
        href: `/programmes/${p.id}`,
        say: (t) => {
          const w = t.messages.approval;
          const title = decision === "approve" ? (r.kind === "CANCEL" ? w.cancelApproved : w.changeApproved) : r.kind === "CANCEL" ? w.cancelRejected : w.changeRejected;
          return { title: fmt(title, { title: p.title }), body: `${fmt(decision === "approve" ? w.approvedBody : w.rejectedBody, { name: signedName(user, t.common.anAdmin) })}${note ? fmt(w.note, { note }) : ""}` };
        },
      });
      await audit(tx, {
        actorId: user.id,
        action: decision === "approve" ? "programme.change.approve" : "programme.change.reject",
        entityType: "programme",
        entityId: p.id,
        summary: `${decision === "approve" ? "Approved" : "Rejected"} the ${what} of “${p.title}”${changeEn ? ` (${changeEn})` : ""}${note ? `. Note: ${note}` : ""}`,
        data: { requestId: r.id, requestedById: r.requestedById, ...(override ? { clashOverride: override } : {}) },
      });
    });
    message = decision === "approve" ? (r.kind === "CANCEL" ? "Approved: the programme is cancelled." : "Approved: the new time is now official.") : "Rejected. The person who asked has been told.";
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message };
}

/** The person who asked takes a pending request back. */
export async function withdrawChangeRequest(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const r = await prisma.programmeChangeRequest.findUnique({ where: { id }, include: { programme: { select: { title: true, executiveId: true } } } });
  if (r) await assertSeesProgramme(user, r.programmeId);
  if (!r || r.requestedById !== user.id) throw new AuthorizationError("Only the person who asked can withdraw this request.");
  await assertExecutiveVisible(user, r.programme.executiveId);
  await prisma.$transaction(async (tx) => {
    const res = await tx.programmeChangeRequest.updateMany({ where: { id, status: "PENDING" }, data: { status: "WITHDRAWN", decidedById: user.id, decidedAt: new Date() } });
    if (res.count > 0) await audit(tx, { actorId: user.id, action: "programme.change.withdraw", entityType: "programme", entityId: r.programmeId, summary: `Withdrew the request to ${r.kind === "CANCEL" ? "cancel" : "move"} “${r.programme.title}”` });
  });
  revalidatePath("/", "layout");
}

/** `end`: the end the page showed, so a double tap or an old page cannot add the minutes twice. */
const ExtendSchema = z.object({ id: uuid, minutes: z.coerce.number().int().min(5).max(600), end: z.iso.datetime() });

/** Record that a programme will run over. Official times stay unchanged; expected end moves. */
export async function extendProgramme(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(EVERYONE);
    const parsed = ExtendSchema.safeParse(formObject(formData));
    if (!parsed.success) return { error: "Choose between 5 and 600 minutes." };
    const out = await extendProgrammeBy(user, parsed.data.id, parsed.data.minutes, { fromEnd: new Date(parsed.data.end) });
    if (!out.changed) {
      revalidatePath("/", "layout");
      return { error: fmt((await getDictionary()).queue.endChanged, { time: formatTime(out.expectedEnd) }) };
    }
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function clearExtension(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const p = await prisma.programme.findUnique({ where: { id } });
  if (p) await assertSeesProgramme(user, p.id);
  if (!p) return;
  await assertExecutiveVisible(user, p.executiveId);
  await prisma.$transaction(async (tx) => {
    await tx.programme.update({ where: { id }, data: { expectedEnd: null, updatedById: user.id, version: { increment: 1 } } });
    await audit(tx, { actorId: user.id, action: "programme.extend.clear", entityType: "programme", entityId: id, summary: `“${p.title}”: expected end reset to official end` });
  });
  revalidatePath("/", "layout");
}

/** What any PA of the executive may delete; anything further along needs an approver. */
const DELETABLE_BY_ANY_PA: ProgrammeStatusValue[] = ["DRAFT", "PLANNED"];

export async function deleteProgramme(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const owner = await prisma.programme.findUnique({ where: { id }, select: { executiveId: true, status: true, title: true, officialStart: true, officialEnd: true, privacy: true, access: { select: { userId: true } } } });
  if (!owner) throw new AuthorizationError("This programme no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  await assertSeesProgramme(user, id);
  // Deleting a confirmed (or cancelled/postponed) programme would get around the approval rule and
  // its history, so only an approver may do it; everyone else deletes only drafts and planned ones.
  if (!DELETABLE_BY_ANY_PA.includes(owner.status) && !(await isScheduleApprover(user, owner.executiveId))) {
    throw new AuthorizationError("Only the Primary PA or Lead PA can delete this programme. Use “Request cancellation” instead.");
  }
  const files = await prisma.$transaction(async (tx) => {
    const attached = await tx.programmeAttachment.findMany({ where: { programmeId: id }, select: { storageKey: true } });
    // Tasks the system made for this programme (a missed wedding or function) exist only because of
    // it: without the link they would show to every PA, so they go with it.
    const systemTasks = await tx.task.deleteMany({ where: { programmeId: id, createdById: null } });
    const gone = await tx.programme.deleteMany({ where: { id, status: owner.status } });
    if (gone.count === 0) throw new AuthorizationError("Someone changed this programme at the same moment. Reload the page and try again.");
    const p = owner;
    if (ON_SCHEDULE.includes(owner.status)) {
      await alertScheduleChange(tx, { executiveId: owner.executiveId, programmeId: null, title: owner.title, starts: [owner.officialStart], say: (t, l) => ({ body: fmt(t.messages.schedule.removed, { slot: slotText(owner, l) }) }), actorId: user.id, severity: "critical", always: isProtected(owner.status), privacy: { privacy: owner.privacy, chosen: owner.access.flatMap((a) => (a.userId ? [a.userId] : [])) } });
    }
    await audit(tx, { actorId: user.id, action: "programme.delete", entityType: "programme", entityId: id, summary: `Deleted “${p.title}” (${p.officialStart.toISOString()})${attached.length ? ` with ${attached.length} attachment(s)` : ""}${systemTasks.count ? ` and ${systemTasks.count} task(s) made for it` : ""}` });
    return attached;
  });
  // Files go only after the rows are gone, so a failed delete never leaves rows pointing at nothing.
  await Promise.all(files.map((f) => removeStoredFile(f.storageKey)));
  revalidatePath("/", "layout");
  redirect("/programmes");
}

/** Attach a notice, letter, photo or PDF (max 5 MB) to a programme. */
export async function uploadProgrammeAttachment(_: FormState, formData: FormData): Promise<FormState> {
  let storedKey: string | null = null;
  try {
    const user = await authorize(MANAGERS);
    const programmeId = uuid.parse(formData.get("programmeId"));
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to attach.", fieldErrors: { file: "Choose a file to attach." } };
    const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { executiveId: true, title: true, _count: { select: { attachments: true } } } });
    if (p) await assertSeesProgramme(user, programmeId);
    if (!p) return { error: "This programme no longer exists." };
    await assertExecutiveVisible(user, p.executiveId);
    if (p._count.attachments >= ATTACHMENTS_PER_PROGRAMME) return { error: `A programme can have at most ${ATTACHMENTS_PER_PROGRAMME} attachments. Remove one first.` };

    const prepared = await prepareUpload(file);
    storedKey = await storeFile(prepared);
    const key = storedKey;
    await prisma.$transaction(async (tx) => {
      const a = await tx.programmeAttachment.create({
        data: { programmeId, fileName: prepared.fileName, contentType: prepared.contentType, sizeBytes: prepared.bytes.length, sha256: prepared.sha256, storageKey: key, uploadedById: user.id },
      });
      await audit(tx, {
        actorId: user.id,
        action: "attachment.upload",
        entityType: "programme",
        entityId: programmeId,
        summary: `Attached “${prepared.fileName}” (${formatBytes(prepared.bytes.length)}) to “${p.title}”`,
        data: { attachmentId: a.id, sha256: prepared.sha256, contentType: prepared.contentType },
      });
    });
    storedKey = null;
    revalidatePath("/", "layout");
    return { ok: true, message: `Attached “${prepared.fileName}”.` };
  } catch (err) {
    if (storedKey) await removeStoredFile(storedKey);
    if (err instanceof UploadRejected) return { error: err.message, fieldErrors: { file: err.message } };
    return errorState(err);
  }
}

export async function deleteProgrammeAttachment(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = uuid.parse(formData.get("id"));
  const a = await prisma.programmeAttachment.findUnique({ where: { id }, include: { programme: { select: { id: true, title: true, executiveId: true } } } });
  if (a) await assertSeesProgramme(user, a.programme.id);
  if (!a) throw new AuthorizationError("This attachment no longer exists.");
  await assertExecutiveVisible(user, a.programme.executiveId);
  await prisma.$transaction(async (tx) => {
    await tx.programmeAttachment.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "attachment.delete", entityType: "programme", entityId: a.programme.id, summary: `Removed “${a.fileName}” from “${a.programme.title}”`, data: { attachmentId: id, sha256: a.sha256 } });
  });
  await removeStoredFile(a.storageKey);
  revalidatePath("/", "layout");
  redirect(`/programmes/${a.programme.id}`);
}
