import "server-only";
import { seesProgramme, type PlanViewer } from "@/server/programme-privacy";
import { programmeAllowed, type StaffAccessView } from "@/lib/staff-access";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import { MIN_REASON, isProtected } from "@/lib/change-requests";
import { EXECUTIVE_TRANSITIONS, PROGRAMME_STATUS, PROGRAMME_TRANSITIONS, type ProgrammeStatusValue } from "@/lib/labels";
import type { Role } from "@/lib/permissions";
import { addMinutes, formatTime, todayKey } from "@/lib/time";
import { tooEarlyMessage } from "@/lib/programme-timing";
import { isScheduleApprover } from "@/server/change-requests";
import { executiveIdsFor } from "@/server/visibility";
import { checkProgrammeSlot } from "@/server/day-plan";
import { alertScheduleChange, type AlertWords } from "@/server/schedule-alerts";
import { slotText } from "@/lib/slot-text";
import { fmt } from "@/i18n";

// Programme status changes shared by the web (Server Actions in programmes/actions.ts, after
// authorize()) and the Telegram buttons (src/server/telegram/bot.ts, after the chat is matched
// to its linked account). The same rules apply on both channels; the channel is recorded.

export interface Actor {
  /** null: staff without a login, answering in their own Telegram chat. */
  id: string | null;
  name: string;
  role: Role;
  /** Role "staff": what the login may do (CurrentUser.staff). Missing for a staff actor = nothing. */
  staff?: StaffAccessView | null;
  /** A staff chat: who may mark this programme is decided there, instead of by the role. */
  allows?: (p: { id: string; executiveId: string; officialStart: Date; officialEnd: Date; expectedEnd: Date | null; status: ProgrammeStatusValue }) => Promise<boolean> | boolean;
}

export type Channel = "web" | "telegram";

/** "Changed" when this call made the change; "unchanged" when someone else changed it first. */
export type Outcome = { result: "changed"; title: string } | { result: "unchanged"; title: string; current: ProgrammeStatusValue };

// Without an account the name is written down, so the history still says who it was.
const via = (actor: Actor, channel: Channel, note?: string | null) =>
  channel === "telegram" ? [note, actor.id === null ? `${actor.name}, via Telegram` : "via Telegram"].filter(Boolean).join(" · ") : (note ?? null);
const inTelegram = (actor: Actor, channel: Channel) => (channel !== "telegram" ? "" : actor.id === null ? ` (${actor.name}, Telegram)` : " (Telegram)");
const isApprover = async (actor: Actor, executiveId: string) => actor.id !== null && isScheduleApprover({ id: actor.id, role: actor.role }, executiveId);

async function loadVisible(actor: Actor, id: string) {
  const p = await prisma.programme.findUnique({ where: { id } });
  if (!p) throw new AuthorizationError("This programme no longer exists.");
  if (actor.allows) {
    if (!(await actor.allows(p))) throw new AuthorizationError();
    return p;
  }
  if (actor.id === null) throw new AuthorizationError();
  const visible = await executiveIdsFor({ id: actor.id, role: actor.role });
  if (visible && !visible.includes(p.executiveId)) throw new AuthorizationError();
  // A private programme the person does not see whole is not there for them (src/server/programme-privacy.ts).
  if (!(await seesProgramme({ id: actor.id, role: actor.role }, p.id))) throw new AuthorizationError("This programme no longer exists.");
  // A staff login marks programmes only when allowed, and only within its schedule range.
  if (actor.role === "staff" && !(actor.staff?.markProgrammes && programmeAllowed(actor.staff, todayKey(), p))) throw new AuthorizationError();
  return p;
}

/** Not on the schedule: the clash engine and the day ignore these (drafts are only shown). */
const OFF_SCHEDULE: ProgrammeStatusValue[] = ["DRAFT", "CANCELLED", "POSTPONED"];

/** Critical clashes the programme would cause back on the schedule (same check as saving it). */
export async function scheduleClashes(p: { id: string; executiveId: string; title: string; officialStart: Date; officialEnd: Date; venueId: string | null }, viewer: PlanViewer): Promise<string[]> {
  const executive = await prisma.executive.findUnique({ where: { id: p.executiveId }, select: { id: true, defaultBufferMinutes: true } });
  if (!executive) return [];
  const check = await checkProgrammeSlot(executive, { id: p.id, title: p.title, start: p.officialStart, end: p.officialEnd, venueId: p.venueId }, viewer);
  return check.issues.filter((i) => i.severity === "critical").map((i) => i.message);
}

export async function setProgrammeStatus(
  actor: Actor,
  id: string,
  to: ProgrammeStatusValue,
  opts: { note?: string | null; channel?: Channel; clashReason?: string | null } = {},
): Promise<Outcome> {
  const channel = opts.channel ?? "web";
  const p = await loadVisible(actor, id);
  if (p.status === to) return { result: "unchanged", title: p.title, current: p.status };
  if (!PROGRAMME_TRANSITIONS[p.status].includes(to)) throw new AuthorizationError(`Cannot change from ${PROGRAMME_STATUS[p.status].label} to ${PROGRAMME_STATUS[to].label}.`);
  // The executive and staff logins report what happened; they do not plan, cancel or postpone.
  if ((actor.role === "executive" || actor.role === "staff") && !EXECUTIVE_TRANSITIONS.includes(to)) throw new AuthorizationError();
  // En route, started or completed only once its day has come (src/lib/programme-timing.ts).
  const early = tooEarlyMessage(to, p.officialStart);
  if (early) throw new AuthorizationError(early);
  if (to === "CANCELLED") throw new AuthorizationError("Give a reason to cancel: use “Cancel programme” on the programme page.");
  if (to === "POSTPONED") {
    // Postponing takes it off the day like a cancellation: always with a reason, and for a
    // confirmed programme only by an approver (others send a cancellation request instead).
    if ((opts.note ?? "").trim().length < MIN_REASON) throw new AuthorizationError(`Give a reason to postpone (at least ${MIN_REASON} characters).`);
    if (isProtected(p.status) && !(await isApprover(actor, p.executiveId))) {
      throw new AuthorizationError("Only the Primary PA or Lead PA can postpone a confirmed programme. Ask them, or request a cancellation with a reason.");
    }
  }
  if (isProtected(p.status) && !isProtected(to) && !(await isApprover(actor, p.executiveId))) {
    throw new AuthorizationError("Only the Primary PA or Lead PA can take a confirmed programme back to planning.");
  }
  // Bringing back a cancelled or postponed programme undoes a decision: approvers only.
  if ((p.status === "CANCELLED" || p.status === "POSTPONED") && !(await isApprover(actor, p.executiveId))) {
    throw new AuthorizationError("Only the Primary PA or Lead PA can bring back a cancelled or postponed programme.");
  }
  // Back on the schedule (from a draft, cancelled or postponed): the same clash check as saving it.
  let clashOverride: { reason: string; clashes: string[] } | null = null;
  if (OFF_SCHEDULE.includes(p.status) && !OFF_SCHEDULE.includes(to)) {
    const clashes = await scheduleClashes(p, { id: actor.id ?? "", role: actor.role });
    if (clashes.length > 0) {
      const reason = (opts.clashReason ?? "").trim().slice(0, 300);
      if (reason.length < 5) throw new AuthorizationError(`This time clashes with the day's plan: ${clashes[0]} To go ahead, tick “Save anyway” and give a reason.`);
      clashOverride = { reason, clashes };
    }
  }
  const changed = await prisma.$transaction(async (tx) => {
    // The day rule was checked against this start: a programme moved meanwhile is not changed.
    const res = await tx.programme.updateMany({ where: { id, status: p.status, officialStart: p.officialStart }, data: { status: to, updatedById: actor.id, version: { increment: 1 } } });
    if (res.count === 0) return false; // someone changed it at the same moment: keep theirs
    await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: to, note: via(actor, channel, opts.note), actorId: actor.id } });
    // Postponed, or back on the schedule: the executive and the PAs are told (next 48 hours).
    const alert: AlertWords | null =
      to === "POSTPONED" && !OFF_SCHEDULE.includes(p.status)
        ? (t, l) => ({ body: fmt(t.messages.schedule.postponed, { slot: slotText(p, l), reason: opts.note?.trim() ?? "" }) })
        : OFF_SCHEDULE.includes(p.status) && !OFF_SCHEDULE.includes(to)
          ? (t, l) => ({ body: fmt(p.status === "DRAFT" ? t.messages.schedule.fromDraft : t.messages.schedule.back, { slot: slotText(p, l) }) })
          : null;
    // Confirmed programmes are always announced, like approved changes.
    if (alert) await alertScheduleChange(tx, { executiveId: p.executiveId, programmeId: id, title: p.title, starts: [p.officialStart], say: alert, actorId: actor.id, always: isProtected(p.status) || isProtected(to) });
    await audit(tx, {
      actorId: actor.id,
      action: "programme.status",
      entityType: "programme",
      entityId: id,
      summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → ${PROGRAMME_STATUS[to].label}${to === "POSTPONED" && opts.note ? `. Reason: ${opts.note.trim()}` : ""}${clashOverride ? ` despite a clash: ${clashOverride.reason}` : ""}${inTelegram(actor, channel)}`,
      ...(clashOverride ? { data: { clashOverride } } : {}),
    });
    return true;
  });
  if (changed) return { result: "changed", title: p.title };
  const now = await prisma.programme.findUnique({ where: { id }, select: { status: true } });
  return { result: "unchanged", title: p.title, current: now?.status ?? p.status };
}

/**
 * It took place but nobody marked it: Ongoing → Completed in one step, after its end. `overNow`: the
 * person is there and says it is over, so it only has to have started.
 */
export async function recordProgrammeHeld(actor: Actor, id: string, opts: { channel?: Channel; overNow?: boolean } = {}): Promise<Outcome> {
  const channel = opts.channel ?? "web";
  const p = await loadVisible(actor, id);
  if (!["PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status)) return { result: "unchanged", title: p.title, current: p.status };
  const end = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  if ((opts.overNow ? p.officialStart : end) > new Date()) throw new AuthorizationError("This programme has not ended yet.");
  const note = via(actor, channel, opts.overNow ? "Said to be over" : channel === "telegram" ? "Confirmed afterwards" : "Confirmed afterwards from the dashboard");
  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.programme.updateMany({ where: { id, status: p.status, officialStart: p.officialStart, officialEnd: p.officialEnd }, data: { status: "COMPLETED", updatedById: actor.id, version: { increment: 1 } } });
    if (res.count === 0) return false;
    await tx.programmeStatusEvent.createMany({
      data: [
        { programmeId: id, fromStatus: p.status, toStatus: "ONGOING", actorId: actor.id, note },
        { programmeId: id, fromStatus: "ONGOING", toStatus: "COMPLETED", actorId: actor.id, note },
      ],
    });
    await audit(tx, { actorId: actor.id, action: "programme.status", entityType: "programme", entityId: id, summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → Completed (took place)${inTelegram(actor, channel)}` });
    return true;
  });
  if (changed) return { result: "changed", title: p.title };
  const now = await prisma.programme.findUnique({ where: { id }, select: { status: true } });
  return { result: "unchanged", title: p.title, current: now?.status ?? p.status };
}

/** The most a programme can be recorded as running over, in total. */
export const MAX_RUNNING_OVER_MIN = 12 * 60;
/** A Telegram "running over" answer is taken only up to this long after the expected end. */
const TELEGRAM_EXTEND_WITHIN_HOURS = 12;

/**
 * Running over: the expected end moves; official times never change. `fromEnd`: the end the person
 * saw when they tapped (Telegram question). If it has moved since, someone already answered, and
 * nothing changes (two people tapping +15 must not add 30).
 */
export async function extendProgrammeBy(actor: Actor, id: string, minutes: number, opts: { channel?: Channel; fromEnd?: Date } = {}): Promise<{ title: string; expectedEnd: Date; changed: boolean }> {
  const channel = opts.channel ?? "web";
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) throw new AuthorizationError("Choose between 5 and 600 minutes.");
  const p = await loadVisible(actor, id);
  if (p.status === "COMPLETED" || p.status === "CANCELLED" || p.status === "POSTPONED") throw new AuthorizationError("This programme has already finished.");
  const early = tooEarlyMessage("RUNNING_OVER", p.officialStart);
  if (early) throw new AuthorizationError(early);
  const base = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  if (opts.fromEnd && Math.floor(opts.fromEnd.getTime() / 60_000) !== Math.floor(base.getTime() / 60_000)) return { title: p.title, expectedEnd: base, changed: false };
  // An old Telegram question must not reopen a programme someone forgot to close days ago.
  if (channel === "telegram" && Date.now() - base.getTime() > TELEGRAM_EXTEND_WITHIN_HOURS * 3600_000) throw new AuthorizationError("This question is too old. Open the programme in the app and record the end time there.");
  const expectedEnd = addMinutes(base, minutes);
  if (expectedEnd.getTime() - p.officialEnd.getTime() > MAX_RUNNING_OVER_MIN * 60_000) throw new AuthorizationError("It is already recorded as running over by many hours. Check the programme and correct its times.");
  await prisma.$transaction(async (tx) => {
    // Only if nobody extended or ended it at the same moment (two people tapping +15 must not add 30).
    const res = await tx.programme.updateMany({ where: { id, status: p.status, expectedEnd: p.expectedEnd, officialStart: p.officialStart, officialEnd: p.officialEnd }, data: { expectedEnd, updatedById: actor.id, version: { increment: 1 } } });
    if (res.count === 0) throw new AuthorizationError("Someone else just changed the end time. Check the programme and try again.");
    await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: p.status, minutes, newEnd: expectedEnd, actorId: actor.id, note: via(actor, channel, `Running over: +${minutes} min, expected end ${formatTime(expectedEnd)}`) } });
    await audit(tx, { actorId: actor.id, action: "programme.extend", entityType: "programme", entityId: id, summary: `“${p.title}” extended by ${minutes} min (expected end ${formatTime(expectedEnd)})${inTelegram(actor, channel)}` });
  });
  return { title: p.title, expectedEnd, changed: true };
}
