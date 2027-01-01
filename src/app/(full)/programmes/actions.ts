"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { askAnyway, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { changes } from "@/lib/changes";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { isUuid } from "@/lib/ids";
import { assumedEnd, visitEnd, checkProgramme, markAs, onSchedule, postponeTo, type MarkChoice } from "@/lib/programme-rules";
import { istDateKey, parseDateKey } from "@/lib/time";
import { ATTACHMENTS_PER_PROGRAMME } from "@/lib/attachment-rules";
import { getDictionary, getLocale } from "@/i18n/server";
import { isParliament } from "@/lib/where-region";
import { assemblyPlace, parliamentPlace } from "@/server/parliament";
import { marksFit } from "@/lib/trip-rules";
import { NO_BREAK, attendIn } from "@/server/trip-marks";
import { audit } from "@/server/audit";
import { prepareUpload, removeStoredFile, storeFile, UploadRejected, type PreparedFile } from "@/server/files";
import { inheritCrew } from "@/server/day-crew";
import { dropLinesOf } from "@/server/voice-lines";
import { eyesOf, mayOpen, mustSee, mustSeeTodo, viewersFollow } from "@/server/private";
import { loosenLegs } from "@/server/journeys";
import { kindByName, kindRows } from "@/server/kinds";
import { cleanText } from "@/lib/fund-input";
import { ASSEMBLY, isSitting, KIND_NAME_MAX, NEW_KIND, PARLIAMENT, PRIVATE, toChoose } from "@/lib/kinds";
import { guardedCars } from "@/server/guarded";
import { closePromise, PROMISE_NOTE_MAX, tickPromise } from "@/server/promises";
import { readNamedPlace, placeRow } from "@/server/places";
import { enoughWords } from "@/lib/clash-words";
import { stayUntil } from "@/server/enough";
import { clashCheck, clashLines } from "@/server/programme-plan";
import { visitedOn } from "@/server/visits";
import { ticketLines } from "@/lib/trip-troubles";
import { alertWords } from "@/i18n/alert-messages";

// Programmes and invitations (REBUILD.md 10 and 11). Every action: authorize, check, one
// transaction with the audit line, then revalidate. Official times are never changed by the app:
// a person saves them, and a clash is shown first ("save anyway" is that person's choice).

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

async function fileFrom(form: FormData): Promise<{ ok: true; file: PreparedFile | null } | { ok: false; result: ActionResult }> {
  const f = form.get("file");
  if (!(f instanceof File) || f.size === 0) return { ok: true, file: null };
  try {
    return { ok: true, file: await prepareUpload(f) };
  } catch (err) {
    if (err instanceof UploadRejected) return { ok: false, result: refuse(err.say, ["file"]) };
    throw err;
  }
}

/** Adds or changes a programme (or an invitation, with mode=invitation). */
export async function saveProgramme(_: ActionState, form: FormData): Promise<ActionResult> {
  let goTo = "";
  let stored: string | null = null;
  const result = await guardedCars(async () => {
    const user = await authorize();
    const newKind = str(form, "kind") === NEW_KIND ? cleanText(form.get("newKind"), KIND_NAME_MAX) : null;
    if (newKind === "") return refuse("kindName", ["newKind"]);
    // One taken off the list stays only with a programme that has it already (checked below).
    const rows = await kindRows();
    const c = checkProgramme(Object.fromEntries(form), [...rows.map((k) => k.code), NEW_KIND]);
    if (!c.ok) return refuse(c.say, c.fields);
    const v = c.value;
    const id = str(form, "id");
    const editing = id !== "";
    if (editing && !isUuid(id)) return refuse("gone");
    if (editing) await mustSee(user, id);
    // Only whoever chooses who sees it may open it to everybody. The version below catches a change meanwhile.
    if (editing && v.kind !== PRIVATE && (await prisma.programme.findUnique({ where: { id }, select: { kind: true } }))?.kind === PRIVATE && !(await mayOpen(user, id))) return refuse("notAllowed");
    const asInvitation = !editing && str(form, "mode") === "invitation";
    const invitedBy = str(form, "invitedBy").trim().replace(/\s+/g, " ").slice(0, 200) || null;
    const anyway = str(form, "anyway") === "1";

    // The place as it was is kept without a new look-up.
    const placeWas = str(form, "placeWas");
    const placeLink = str(form, "placeLink").trim().slice(0, 2001);
    const keepPlace = editing && v.place !== null && v.place === placeWas && placeLink === str(form, "linkWas");
    const place: Awaited<ReturnType<typeof readNamedPlace>> = keepPlace ? { ok: true, found: null } : await readNamedPlace(v.place, placeLink, user.id);
    // Parliament without another place is at the Parliament House, with its position for the way there.
    if (place.ok && !keepPlace && v.kind === PARLIAMENT && !placeLink && (!v.place || isParliament({ name: v.place, latitude: null, longitude: null }))) place.found = parliamentPlace(await getDictionary());
    if (place.ok && !keepPlace && v.kind === ASSEMBLY && !placeLink && !v.place) place.found = assemblyPlace(await getDictionary());
    if (!place.ok) return refuse(place.say, [place.say === "linkInvalid" ? "placeLink" : "place"]);

    const file = await fileFrom(form);
    if (!file.ok) return file.result;
    // Everything else is in order: only now a new type is added to the list.
    if (newKind) {
      const made = await kindByName(user, newKind);
      if (!made.ok) return made.result;
      v.kind = made.code;
    }
    if (file.file) stored = await storeFile(file.file);
    const locale = await getLocale();

    return prisma.$transaction(async (tx) => {
      // The row first (as the other programme actions do, so two of them never wait on each other):
      // two edits moving it to different days must not both pass the version check (security
      // review 24 Dec 2026, item 8). Then one save of a day at a time, so a double tap or two people
      // cannot add the same twice.
      if (editing) await tx.$queryRaw`SELECT 1 FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + v.date}))`;
      const cur = editing ? await tx.programme.findUnique({ where: { id }, include: { place: { select: { name: true } }, _count: { select: { files: true } } } }) : null;
      if (editing && !cur) return refuse("gone");
      if (cur && String(cur.version) !== str(form, "version")) return refuse("stale");
      if (!newKind && !toChoose(rows, cur?.kind).includes(v.kind)) return refuse("kindFirst", ["kind"]);
      if (cur && file.file && cur._count.files >= ATTACHMENTS_PER_PROGRAMME) return refuse("fileRefused", ["file"]);

      const placeId = keepPlace ? cur!.placeId : await placeRow(tx, place.found, user.id, v.kind === PRIVATE ? await eyesOf(user.id) : null);

      if (!editing) {
        // The same title at the same time, just added by this person: the first tap counts.
        const twin = await tx.programme.findFirst({
          where: { title: v.title, startsAt: v.startsAt, reachAt: v.reachAt, createdById: user.id, createdAt: { gt: new Date(Date.now() - 2 * 60_000) } },
          select: { id: true },
        });
        if (twin) {
          goTo = `/programmes/${twin.id}`;
          return { ok: true as const };
        }
      }

      // An end typed before the app stopped asking for it is kept while the times stay the same.
      const sameTimes = !!cur && cur.startsAt.getTime() === v.startsAt.getTime() && (cur.reachAt?.getTime() ?? null) === (v.reachAt?.getTime() ?? null);
      const keepsEnd = sameTimes && !isSitting(v.kind) && !isSitting(cur!.kind);
      let endsAt = keepsEnd ? cur!.endsAt : v.endsAt;
      let endSaid = keepsEnd && cur!.endSaid;

      const scheduled = cur ? onSchedule(cur) : !asInvitation;
      // A stop at one of our works: only a work that is there.
      const workId = str(form, "workId");
      const work = !cur && !asInvitation && isUuid(workId) ? await tx.work.findFirst({ where: { id: workId, removedAt: null }, select: { id: true } }) : null;
      if (work && !isSitting(v.kind)) [endsAt, endSaid] = [visitEnd(v.startsAt, v.reachAt), true];
      // "So many minutes are enough" was tapped in the message: it counts only for the very time asked about.
      const agreed = scheduled ? str(form, "agreed") : "";
      let shorter: { id: string; until: Date } | null = null;
      const asIs = () => ({ id: cur?.id ?? "00000000-0000-0000-0000-000000000000", title: v.title, kind: v.kind, startsAt: v.startsAt, reachAt: v.reachAt, endsAt, endSaid, overAt: sameTimes ? cur!.overAt : null, placeId });
      const enoughKey = (x: { fromId: string; toId: string; leaveAt: Date }) => `${x.fromId}>${x.toId}@${x.leaveAt.toISOString()}`;
      if (agreed) {
        const { enough } = await clashCheck(tx, asIs(), locale);
        if (!enough || enoughKey(enough) !== agreed) return refuse("stale");
        if (enough.fromId === asIs().id) {
          endsAt = enough.leaveAt;
          endSaid = true;
        } else shorter = { id: enough.fromId, until: enough.leaveAt };
      }
      if (scheduled && !anyway) {
        const { lines, enough } = await clashCheck(tx, asIs(), locale, { said: shorter ?? undefined });
        // Somebody else, or the chat, may have added this stop since the page was opened.
        if (work && (await visitedOn(tx, v.date)).has(work.id)) lines.push(alertWords(locale).visit.already);
        const t = await getDictionary();
        const turn = enough && !agreed ? { value: enoughKey(enough), ...enoughWords(t, locale, enough, enough.names[0], enough.names[1]) } : undefined;
        if (lines.length > 0) return askAnyway(lines, { enough: turn, agreed: agreed || undefined });
      }
      if (shorter && !(await stayUntil(tx, user, shorter.id, shorter.until, v.title))) return refuse("stale");

      const data = {
        kind: v.kind,
        title: v.title,
        description: v.description,
        placeId,
        startsAt: v.startsAt,
        reachAt: v.reachAt,
        endsAt,
        endSaid,
        quiet: v.quiet,
        contactName: v.contactName,
        contactPhoneSealed: sealField(v.contactPhone, FIELD.programmeContactPhone),
        updatedById: user.id,
      };
      const placeName = keepPlace ? (cur!.place?.name ?? null) : (place.found?.name ?? null);
      const now = { kind: v.kind, title: v.title, date: v.date, start: v.start, reach: v.reach, until: v.until, quiet: v.quiet ? "on" : null, place: placeName, contactName: v.contactName, description: v.description ? "…" : null };
      let rowId: string;
      if (cur) {
        const oldPhone = openField(cur.contactPhoneSealed, FIELD.programmeContactPhone);
        const old = {
          kind: cur.kind,
          title: cur.title,
          date: istDateKey(cur.startsAt),
          start: formatHM(cur.startsAt),
          reach: cur.reachAt ? formatHM(cur.reachAt) : null,
          until: isSitting(cur.kind) ? formatHM(cur.endsAt) : null,
          quiet: cur.quiet ? "on" : null,
          place: cur.place?.name ?? null,
          contactName: cur.contactName,
          description: cur.description ? "…" : null,
        };
        const diff = changes(old, now);
        const phoneChanged = (oldPhone ?? null) !== (v.contactPhone ?? null);
        const placeMoved = placeId !== cur.placeId && !diff.changed.includes("place");
        const descChanged = (cur.description ?? null) !== (v.description ?? null);
        if (diff.changed.length === 0 && !phoneChanged && !descChanged && !placeMoved && !file.file && endsAt.getTime() === cur.endsAt.getTime()) {
          goTo = `/programmes/${cur.id}`;
          return { ok: true as const };
        }
        // "Left from there" was said about the old time.
        const again = !!cur.overAt && cur.startsAt.getTime() !== v.startsAt.getTime();
        await tx.programme.update({ where: { id: cur.id }, data: { ...data, ...(again ? { overAt: null, overVia: null } : {}), version: { increment: 1 } } });
        // So were "left" and "arrived", when it goes to another day.
        const marked = await tx.trip.findUnique({ where: { programmeId: cur.id }, select: { id: true, departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } });
        const unmark = marked && (marked.departedAt || marked.arrivedAt) && !marksFit(marked, cur, v, marked.legs) ? marked : null;
        if (unmark) await tx.trip.update({ where: { id: unmark.id }, data: { departedAt: null, departedById: null, departedByPersonId: null, departedVia: null, ...NO_BREAK, arrivedAt: null, arrivedById: null, arrivedByPersonId: null, arrivedVia: null, timesReason: null, timesReasonFor: null, updatedById: user.id, version: { increment: 1 } } });
        // On another day its flights and trains go to the programme that suits them, or stand on their own; a break was for that day.
        if (istDateKey(cur.startsAt) !== v.date) {
          await loosenLegs(tx, cur.id, { gone: false, now: new Date() });
          await tx.trip.updateMany({ where: { programmeId: cur.id, breakMinutes: { not: null } }, data: { breakMinutes: null, breakKind: null, breakPlace: null, breakOnWay: true, version: { increment: 1 } } });
        }
        rowId = cur.id;
        await viewersFollow(tx, user, cur.id, cur.kind, v.kind);
        const closed = v.kind === "private" && cur.kind !== "private";
        if (closed || v.title !== cur.title) {
          const legs = closed ? await tx.tripLeg.findMany({ where: { trip: { programmeId: cur.id } }, select: { fromText: true, toText: true } }) : [];
          await dropLinesOf(tx, cur.title, legs.flatMap((l) => [l.fromText, l.toText]));
        }
        const what = [...diff.changed.map(String), ...(placeMoved ? ["position of the place"] : []), ...(phoneChanged ? ["phone"] : []), ...(descChanged && !diff.changed.includes("description") ? ["description"] : []), ...(file.file ? ["file added"] : [])];
        await audit(tx, actorOf(user), "app", {
          action: "programme.update",
          entityType: "programme",
          entityId: cur.id,
          summary: `Programme changed: ${v.title} (${what.join(", ")})${anyway ? ", saved despite a clash" : ""}`,
          secret: cur.kind === "private",
          before: { ...diff.before, ...(again ? { over: cur.overAt!.toISOString() } : {}), ...(unmark ? { left: unmark.departedAt?.toISOString() ?? null, arrived: unmark.arrivedAt?.toISOString() ?? null } : {}) } as never,
          // Never the number itself, only that it changed.
          after: { ...diff.after, ...(again ? { over: null } : {}), ...(unmark ? { left: null, arrived: null } : {}), ...(placeMoved ? { position: "changed" } : {}), ...(phoneChanged ? { phone: "changed" } : {}), ...(descChanged ? { description: v.description ? "…" : null } : {}), ...(file.file ? { file: "added" } : {}) } as never,
        });
        // Marked attended by its marks, and now at another time: that may no longer be so.
        await attendIn(tx, cur.id, new Date());
      } else {
        const row = await tx.programme.create({
          data: { ...data, workId: work?.id ?? null, invitation: asInvitation ? "open" : null, invitedBy: asInvitation ? invitedBy : null, createdById: user.id },
          select: { id: true },
        });
        rowId = row.id;
        await viewersFollow(tx, user, row.id, null, v.kind);
        if (!asInvitation) await inheritCrew(tx, user, { id: row.id, title: v.title, kind: v.kind, startsAt: v.startsAt });
        await audit(tx, actorOf(user), "app", {
          action: asInvitation ? "invitation.create" : "programme.create",
          entityType: "programme",
          entityId: row.id,
          summary: `${asInvitation ? "Invitation added" : "Programme added"}: ${v.title}, ${v.date} ${v.start}${v.reach ? ` (be there ${v.reach})` : ""}${anyway ? ", saved despite a clash" : ""}`,
          after: now as never,
        });
      }
      if (agreed && !shorter) await audit(tx, actorOf(user), "app", { action: "programme.enough", entityType: "programme", entityId: rowId, summary: `${v.title}: they leave at ${formatHM(endsAt)}, to be at the next one in time`, after: { until: formatHM(endsAt) } });
      if (file.file && stored) {
        await tx.programmeFile.create({
          data: { programmeId: rowId, fileName: file.file.fileName, contentType: file.file.contentType, sizeBytes: file.file.bytes.length, sha256: file.file.sha256, storageKey: stored, uploadedById: user.id },
        });
        stored = null; // kept: it belongs to the row now
      }
      goTo = `/programmes/${rowId}`;
      return { ok: true as const };
    });
  });
  if (stored) await removeStoredFile(stored);
  if (!result.ok || !goTo) return result;
  revalidatePath("/", "layout");
  redirect(goTo);
}

function formatHM(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

const MARKS: Record<string, MarkChoice> = { attended: "attended", missed: "missed", planned: "planned" };

/** പങ്കെടുത്തു / പങ്കെടുത്തില്ല, or back to not marked. The form posts the version it showed. */
export async function markProgramme(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const choice = MARKS[str(form, "mark")];
    if (!isUuid(id) || !choice) return refuse("invalid");
    await mustSee(user, id);
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows[0]) return refuse("gone");
      const p = await tx.programme.findUniqueOrThrow({ where: { id } });
      if (String(p.version) !== str(form, "version")) return refuse("stale");
      if (!onSchedule(p)) return refuse("invalid");
      const m = markAs(choice, p, new Date());
      if (!m.ok) return refuse(m.say);
      if (m.status === p.status) return { ok: true as const };
      await tx.programme.update({ where: { id }, data: { status: m.status, statusAt: new Date(), statusById: user.id, version: { increment: 1 }, updatedById: user.id } });
      if (m.status === "cancelled") await loosenLegs(tx, id, { gone: false, now: new Date() });
      await audit(tx, actorOf(user), "app", {
        action: "programme.status",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: ${p.status} → ${m.status}`,
        before: { status: p.status },
        after: { status: m.status },
      });
      const say = m.status === "attended" ? "attendedSaved" : m.status === "missed" ? "missedSaved" : m.status === "cancelled" ? "cancelledSaved" : "undone";
      return { ok: true as const, say };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** മാറ്റിവെച്ചു: the old one keeps its day (violet), a new programme is made on the new day. */
export async function postponeProgramme(_: ActionState, form: FormData): Promise<ActionResult> {
  let goTo = "";
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const day = str(form, "day");
    if (!isUuid(id)) return refuse("invalid");
    await mustSee(user, id);
    if (!parseDateKey(day)) return refuse("dateMissing", ["day"]);
    const anyway = str(form, "anyway") === "1";
    const locale = await getLocale();
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows[0]) return refuse("gone");
      const p = await tx.programme.findUniqueOrThrow({ where: { id }, include: { files: true } });
      if (String(p.version) !== str(form, "version")) return refuse("stale");
      if (!onSchedule(p)) return refuse("invalid");
      if (p.status === "postponed") return refuse("postponedAlready");
      const to = postponeTo(p, day);
      if (!to.ok) return refuse(to.say, ["day"]);
      // "So many minutes are enough" was said for the next programme of the old day.
      if (p.endSaid) to.endsAt = assumedEnd(to.startsAt, to.reachAt);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + day}))`;
      const trip = await tx.trip.findUnique({ where: { programmeId: p.id }, include: { people: { select: { personId: true } }, legs: { orderBy: { departsAt: "asc" }, select: { mode: true, carrier: true, fromText: true, toText: true, departsAt: true } } } });
      if (!anyway) {
        const lines = await clashLines(tx, { id: "00000000-0000-0000-0000-000000000000", title: p.title, kind: p.kind, startsAt: to.startsAt, reachAt: to.reachAt, endsAt: to.endsAt, placeId: p.placeId }, locale, { without: [p.id] });
        // A ticket is for the old day: it stays there, and somebody has to change it.
        const tickets = ticketLines(trip?.legs ?? [], await getDictionary());
        if (lines.length > 0) return askAnyway([...lines, ...tickets]);
        if (tickets.length > 0) return { ok: false as const, say: "ticketStays" as const, lines: tickets, confirm: true };
      }
      const fresh = await tx.programme.create({
        data: {
          kind: p.kind,
          title: p.title,
          description: p.description,
          placeId: p.placeId,
          startsAt: to.startsAt,
          reachAt: to.reachAt,
          endsAt: to.endsAt,
          quiet: p.quiet,
          invitation: p.invitation,
          invitedBy: p.invitedBy,
          contactName: p.contactName,
          contactPhoneSealed: p.contactPhoneSealed,
          workId: p.workId,
          postponedFromId: p.id,
          createdById: user.id,
          updatedById: user.id,
        },
        select: { id: true },
      });
      const viewers = await tx.programmeViewer.findMany({ where: { programmeId: p.id }, select: { userId: true, personId: true, addedById: true } });
      if (viewers.length) await tx.programmeViewer.createMany({ data: viewers.map((x) => ({ ...x, programmeId: fresh.id })) });
      // The invitation letter moves with it; the old day links to the new one.
      if (p.files.length > 0) await tx.programmeFile.updateMany({ where: { programmeId: p.id }, data: { programmeId: fresh.id } });
      // So do the promises that are still open.
      await tx.todo.updateMany({ where: { programmeId: p.id, doneAt: null }, data: { programmeId: fresh.id } });
      // The people going along move too; the old trip's marks stay on the old day. The car is the new day's own.
      if (trip) {
        await tx.trip.create({
          data: {
            programmeId: fresh.id,
            fromPlaceId: trip.fromPlaceId,
            ownKm: trip.ownKm,
            ownMinutes: trip.ownMinutes,
            ownRoad: trip.ownRoad,
            note: trip.note,
            createdById: user.id,
            updatedById: user.id,
            people: { create: trip.people.map((x) => ({ personId: x.personId })) },
          },
        });
      } else await inheritCrew(tx, user, { id: fresh.id, title: p.title, kind: p.kind, startsAt: to.startsAt });
      await tx.programme.update({ where: { id }, data: { status: "postponed", statusAt: new Date(), statusById: user.id, version: { increment: 1 }, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", {
        action: "programme.postpone",
        entityType: "programme",
        entityId: id,
        summary: `${p.title}: postponed from ${istDateKey(p.startsAt)} to ${day}${anyway ? ", saved despite a clash" : ""}`,
        before: { status: p.status, date: istDateKey(p.startsAt) },
        after: { status: "postponed", newId: fresh.id, date: day },
      });
      await loosenLegs(tx, p.id, { gone: false, now: new Date() });
      goTo = `/programmes/${fresh.id}`;
      return { ok: true as const, say: "postponed" as const };
    });
  });
  if (!result.ok || !goTo) return result;
  revalidatePath("/", "layout");
  redirect(goTo);
}

/** സ്വീകരിക്കുക: the invitation goes on the schedule, after the same clash check. */
export async function acceptInvitation(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!isUuid(id)) return refuse("invalid");
    await mustSee(user, id);
    const anyway = str(form, "anyway") === "1";
    const locale = await getLocale();
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows[0]) return refuse("gone");
      const p = await tx.programme.findUniqueOrThrow({ where: { id } });
      if (String(p.version) !== str(form, "version")) return refuse("stale");
      if (p.invitation === "accepted") return { ok: true as const, say: "accepted" as const };
      if (p.invitation !== "open" && p.invitation !== "declined") return refuse("invalid");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + istDateKey(p.startsAt)}))`;
      if (!anyway) {
        const lines = await clashLines(tx, { id: p.id, title: p.title, kind: p.kind, startsAt: p.startsAt, reachAt: p.reachAt, endsAt: p.endsAt, endSaid: p.endSaid, placeId: p.placeId }, locale);
        if (lines.length > 0) return askAnyway(lines);
      }
      await tx.programme.update({ where: { id }, data: { invitation: "accepted", declineReply: null, version: { increment: 1 }, updatedById: user.id } });
      await inheritCrew(tx, user, p);
      await audit(tx, actorOf(user), "app", {
        action: "invitation.accept",
        entityType: "programme",
        entityId: id,
        summary: `Invitation accepted: ${p.title}${anyway ? ", despite a clash" : ""}`,
        before: { invitation: p.invitation },
        after: { invitation: "accepted" },
      });
      return { ok: true as const, say: "accepted" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** പറ്റില്ല: kept as declined with the polite reply the office wrote. The app never sends it. */
export async function declineInvitation(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!isUuid(id)) return refuse("invalid");
    await mustSee(user, id);
    const reply = str(form, "reply").trim().slice(0, 2000) || null;
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows[0]) return refuse("gone");
      const p = await tx.programme.findUniqueOrThrow({ where: { id } });
      if (String(p.version) !== str(form, "version")) return refuse("stale");
      if (p.invitation === "declined") return { ok: true as const, say: "declined" as const };
      if (p.invitation !== "open") return refuse("invalid");
      await tx.programme.update({ where: { id }, data: { invitation: "declined", declineReply: reply, version: { increment: 1 }, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", {
        action: "invitation.decline",
        entityType: "programme",
        entityId: id,
        summary: `Invitation declined: ${p.title}`,
        before: { invitation: p.invitation },
        after: { invitation: "declined" },
      });
      return { ok: true as const, say: "declined" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** ഉറപ്പ് / ചെയ്യാനുള്ളത് on a programme. The same text on the same programme twice counts once. */
export async function addTodo(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const programmeId = str(form, "programmeId");
    if (!isUuid(programmeId)) return refuse("invalid");
    await mustSee(user, programmeId);
    const text = str(form, "text").trim().replace(/\s+/g, " ").slice(0, 500);
    if (!text) return refuse("todoMissing", ["text"]);
    const due = str(form, "dueOn");
    const dueOn = due ? parseDateKey(due) : null;
    if (due && !dueOn) return refuse("dateMissing", ["dueOn"]);
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; title: string }[]>`SELECT "id", "title" FROM "programmes" WHERE "id" = ${programmeId}::uuid FOR UPDATE`;
      if (!rows[0]) return refuse("gone");
      const twin = await tx.todo.findFirst({ where: { programmeId, text, doneAt: null }, select: { id: true } });
      if (twin) return { ok: true as const, say: "added" as const };
      const row = await tx.todo.create({ data: { text, dueOn, programmeId, createdById: user.id }, select: { id: true } });
      await audit(tx, actorOf(user), "app", { action: "todo.create", entityType: "todo", entityId: row.id, summary: `Promise added on ${rows[0].title}: ${text}${due ? ` (by ${due})` : ""}` });
      return { ok: true as const, say: "added" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Ticks something on To do done, or opens a promise again. The form says which it showed, so a double tap does nothing. */
export async function setTodoDone(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const done = str(form, "done");
    if (!isUuid(id) || (done !== "1" && done !== "0")) return refuse("invalid");
    await mustSeeTodo(user, id);
    return prisma.$transaction((tx) => tickPromise(tx, user, id, done === "1"));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** A promise ends without a work: done (what was done) or not possible (why). The words are required. */
export async function closeTodo(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const how = str(form, "how");
    if (!isUuid(id) || (how !== "done" && how !== "cannot")) return refuse("invalid");
    await mustSeeTodo(user, id);
    const note = str(form, "note").trim().replace(/\s+/g, " ").slice(0, PROMISE_NOTE_MAX);
    if (!note) return refuse(how === "done" ? "todoWhat" : "todoWhy", ["note"]);
    return prisma.$transaction((tx) => closePromise(tx, user, id, how, note));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Deletes something on To do after it was asked about. A second tap finds nothing and says so without harm. */
export async function deleteTodo(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!isUuid(id)) return refuse("gone");
    await mustSeeTodo(user, id);
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "todos" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows[0]) return { ok: true as const, say: "deleted" as const };
      const d = await tx.todo.findUniqueOrThrow({ where: { id }, select: { text: true, dueOn: true, doneAt: true, outcome: true, outcomeNote: true, programmeId: true, programme: { select: { title: true, kind: true } } } });
      // As with a deleted programme: reports still know that these were about a private one.
      if (d.programme?.kind === "private") await tx.alert.updateMany({ where: { todoId: id, programmeId: null }, data: { programmeId: d.programmeId } });
      await tx.alert.updateMany({ where: { todoId: id, state: "open" }, data: { state: "closed", answeredAt: new Date() } });
      await tx.todo.delete({ where: { id } });
      await audit(tx, actorOf(user), "app", {
        action: "todo.delete",
        entityType: "todo",
        entityId: id,
        summary: `Deleted from To do: ${d.text}`,
        secret: d.programme?.kind === "private",
        before: { text: d.text, dueOn: d.dueOn?.toISOString().slice(0, 10) ?? null, done: d.doneAt !== null, how: d.outcome, words: d.outcomeNote, programme: d.programme?.title ?? null },
      });
      return { ok: true as const, say: "deleted" as const };
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/**
 * Deletes a programme (or invitation) after the person confirmed it. Its promises stay on To do (not a private one's),
 * a programme postponed from it keeps its own day, and the audit line keeps what it was. A second
 * tap, or a stale page, deletes nothing.
 */
export async function deleteProgramme(_: ActionState, form: FormData): Promise<ActionResult> {
  let goTo = "";
  let keys: string[] = [];
  const result = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!isUuid(id)) return refuse("gone");
    await mustSee(user, id);
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows[0]) return refuse("gone");
      const p = await tx.programme.findUniqueOrThrow({
        where: { id },
        select: { title: true, startsAt: true, reachAt: true, endsAt: true, status: true, invitation: true, kind: true, version: true, files: { select: { storageKey: true } }, todos: { select: { id: true } }, cancelledLegs: { select: { id: true } }, trip: { select: { legs: { select: { id: true } } } } },
      });
      if (String(p.version) !== str(form, "version")) return refuse("stale");
      keys = p.files.map((f) => f.storageKey);
      // Alerts of promises on a private programme keep its id, so reports still leave them out.
      if (p.kind === "private") await tx.$executeRaw`UPDATE "alerts" SET "programmeId" = ${id}::uuid WHERE "programmeId" IS NULL AND "todoId" IN (SELECT "id" FROM "todos" WHERE "programmeId" = ${id}::uuid)`;
      // A ticket that is still ahead does not go with it: it moves to the next day it suits, or stands alone.
      keys.push(...(await loosenLegs(tx, id, { gone: true, now: new Date() })));
      // Its promises would tell about it on To do: those of a private one go with it.
      if (p.kind === "private") await tx.todo.deleteMany({ where: { programmeId: id } });
      await tx.programme.delete({ where: { id } });
      await dropLinesOf(tx, p.title);
      const date = istDateKey(p.startsAt);
      await audit(tx, actorOf(user), "app", {
        action: "programme.delete",
        entityType: "programme",
        entityId: id,
        summary: `Programme deleted: ${p.title} (${date})`,
        secret: p.kind === "private",
        before: { title: p.title, startsAt: p.startsAt.toISOString(), reachAt: p.reachAt?.toISOString() ?? null, endsAt: p.endsAt.toISOString(), status: p.status, invitation: p.invitation, kind: p.kind, files: keys.length, promises: p.todos.length },
        covers: [...p.todos, ...p.cancelledLegs, ...(p.trip?.legs ?? [])].map((x) => x.id),
      });
      goTo = onSchedule(p) ? `/calendar/${date}` : "/programmes?f=invitations";
      return { ok: true as const, say: "deleted" as const };
    });
  });
  if (!result.ok) return result;
  // The files go from the disk only once the row is gone for sure.
  await Promise.all(keys.map((k) => removeStoredFile(k)));
  revalidatePath("/", "layout");
  redirect(goTo);
}
