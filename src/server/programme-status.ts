import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import { MIN_REASON, isProtected } from "@/lib/change-requests";
import { EXECUTIVE_TRANSITIONS, PROGRAMME_STATUS, PROGRAMME_TRANSITIONS, type ProgrammeStatusValue } from "@/lib/labels";
import type { Role } from "@/lib/permissions";
import { addMinutes, formatTime } from "@/lib/time";
import { isScheduleApprover } from "@/server/change-requests";
import { executiveIdsFor } from "@/server/visibility";

// Programme status changes shared by the web (Server Actions in programmes/actions.ts, after
// authorize()) and the Telegram buttons (src/server/telegram/bot.ts, after the chat is matched
// to its linked account). The same rules apply on both channels; the channel is recorded.

export interface Actor {
  id: string;
  name: string;
  role: Role;
}

export type Channel = "web" | "telegram";

/** "Changed" when this call made the change; "unchanged" when someone else changed it first. */
export type Outcome = { result: "changed"; title: string } | { result: "unchanged"; title: string; current: ProgrammeStatusValue };

const via = (channel: Channel, note?: string | null) => (channel === "telegram" ? [note, "via Telegram"].filter(Boolean).join(" · ") : (note ?? null));

async function loadVisible(actor: Actor, id: string) {
  const p = await prisma.programme.findUnique({ where: { id } });
  if (!p) throw new AuthorizationError("This programme no longer exists.");
  const visible = await executiveIdsFor(actor);
  if (visible && !visible.includes(p.executiveId)) throw new AuthorizationError();
  return p;
}

export async function setProgrammeStatus(actor: Actor, id: string, to: ProgrammeStatusValue, opts: { note?: string | null; channel?: Channel } = {}): Promise<Outcome> {
  const channel = opts.channel ?? "web";
  const p = await loadVisible(actor, id);
  if (p.status === to) return { result: "unchanged", title: p.title, current: p.status };
  if (!PROGRAMME_TRANSITIONS[p.status].includes(to)) throw new AuthorizationError(`Cannot change from ${PROGRAMME_STATUS[p.status].label} to ${PROGRAMME_STATUS[to].label}.`);
  if (actor.role === "executive" && !EXECUTIVE_TRANSITIONS.includes(to)) throw new AuthorizationError();
  if (to === "CANCELLED") throw new AuthorizationError("Give a reason to cancel: use “Cancel programme” on the programme page.");
  if (to === "POSTPONED") {
    // Postponing takes it off the day like a cancellation: always with a reason, and for a
    // confirmed programme only by an approver (others send a cancellation request instead).
    if ((opts.note ?? "").trim().length < MIN_REASON) throw new AuthorizationError(`Give a reason to postpone (at least ${MIN_REASON} characters).`);
    if (isProtected(p.status) && !(await isScheduleApprover(actor, p.executiveId))) {
      throw new AuthorizationError("Only the Primary PA or Lead PA can postpone a confirmed programme. Ask them, or request a cancellation with a reason.");
    }
  }
  if (isProtected(p.status) && !isProtected(to) && !(await isScheduleApprover(actor, p.executiveId))) {
    throw new AuthorizationError("Only the Primary PA or Lead PA can take a confirmed programme back to planning.");
  }
  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.programme.updateMany({ where: { id, status: p.status }, data: { status: to, updatedById: actor.id, version: { increment: 1 } } });
    if (res.count === 0) return false; // someone changed it at the same moment: keep theirs
    await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: to, note: via(channel, opts.note), actorId: actor.id } });
    await audit(tx, { actorId: actor.id, action: "programme.status", entityType: "programme", entityId: id, summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → ${PROGRAMME_STATUS[to].label}${to === "POSTPONED" && opts.note ? `. Reason: ${opts.note.trim()}` : ""}${channel === "telegram" ? " (Telegram)" : ""}` });
    return true;
  });
  if (changed) return { result: "changed", title: p.title };
  const now = await prisma.programme.findUnique({ where: { id }, select: { status: true } });
  return { result: "unchanged", title: p.title, current: now?.status ?? p.status };
}

/** It took place but nobody marked it: Ongoing → Completed in one step, after its end. */
export async function recordProgrammeHeld(actor: Actor, id: string, opts: { channel?: Channel } = {}): Promise<Outcome> {
  const channel = opts.channel ?? "web";
  const p = await loadVisible(actor, id);
  if (!["PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status)) return { result: "unchanged", title: p.title, current: p.status };
  const end = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  if (end > new Date()) throw new AuthorizationError("This programme has not ended yet.");
  const note = via(channel, channel === "telegram" ? "Confirmed afterwards" : "Confirmed afterwards from the dashboard");
  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.programme.updateMany({ where: { id, status: p.status }, data: { status: "COMPLETED", updatedById: actor.id, version: { increment: 1 } } });
    if (res.count === 0) return false;
    await tx.programmeStatusEvent.createMany({
      data: [
        { programmeId: id, fromStatus: p.status, toStatus: "ONGOING", actorId: actor.id, note },
        { programmeId: id, fromStatus: "ONGOING", toStatus: "COMPLETED", actorId: actor.id, note },
      ],
    });
    await audit(tx, { actorId: actor.id, action: "programme.status", entityType: "programme", entityId: id, summary: `“${p.title}”: ${PROGRAMME_STATUS[p.status].label} → Completed (took place)${channel === "telegram" ? " (Telegram)" : ""}` });
    return true;
  });
  if (changed) return { result: "changed", title: p.title };
  const now = await prisma.programme.findUnique({ where: { id }, select: { status: true } });
  return { result: "unchanged", title: p.title, current: now?.status ?? p.status };
}

/** Running over: the expected end moves; official times never change. */
export async function extendProgrammeBy(actor: Actor, id: string, minutes: number, opts: { channel?: Channel } = {}): Promise<{ title: string; expectedEnd: Date }> {
  const channel = opts.channel ?? "web";
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) throw new AuthorizationError("Choose between 5 and 600 minutes.");
  const p = await loadVisible(actor, id);
  if (p.status === "COMPLETED" || p.status === "CANCELLED" || p.status === "POSTPONED") throw new AuthorizationError("This programme has already finished.");
  const base = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  const expectedEnd = addMinutes(base, minutes);
  await prisma.$transaction(async (tx) => {
    // Only if nobody extended it at the same moment (two people tapping +15 must not add 30).
    const res = await tx.programme.updateMany({ where: { id, expectedEnd: p.expectedEnd }, data: { expectedEnd, updatedById: actor.id, version: { increment: 1 } } });
    if (res.count === 0) throw new AuthorizationError("Someone else just changed the end time. Check the programme and try again.");
    await tx.programmeStatusEvent.create({ data: { programmeId: id, fromStatus: p.status, toStatus: p.status, actorId: actor.id, note: via(channel, `Running over: +${minutes} min, expected end ${formatTime(expectedEnd)}`) } });
    await audit(tx, { actorId: actor.id, action: "programme.extend", entityType: "programme", entityId: id, summary: `“${p.title}” extended by ${minutes} min (expected end ${formatTime(expectedEnd)})${channel === "telegram" ? " (Telegram)" : ""}` });
  });
  return { title: p.title, expectedEnd };
}
