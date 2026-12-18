import "server-only";
import { prisma } from "@/lib/db";
import { whoSees } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { MISSED_LOOKBACK_DAYS, followUpDue, missedKey, missedReason, type PersonalKind } from "@/lib/programme-kind";
import { oneLine } from "@/lib/schedule-alerts";
import { istDayRange, istDateKey } from "@/lib/time";
import { DEFAULT_LOCALE, fmt, isLocale } from "@/i18n";
import { longDay, shortDay } from "@/i18n/dates";
import { dictionaryFor } from "@/i18n/server";
import { notify } from "@/server/notices";
import { executiveLabel } from "@/lib/executive-label";

const notBanned = { OR: [{ banned: false }, { banned: null }] };

/**
 * Weddings, birthdays and functions the executive did not attend and that have no task yet.
 * Shared by the worker job and the dry run, so both list the same.
 */
async function missedNow(now: Date) {
  const rows = await prisma.programme.findMany({
    where: {
      kind: { not: "OFFICIAL" },
      status: { in: ["PLANNED", "CONFIRMED", "CANCELLED", "POSTPONED"] },
      officialEnd: { gte: new Date(now.getTime() - MISSED_LOOKBACK_DAYS * 24 * 3600_000) },
      executive: { active: true },
      OR: [{ status: { in: ["CANCELLED", "POSTPONED"] } }, { officialEnd: { lt: istDayRange(istDateKey(now)).start } }],
    },
    select: { id: true, title: true, kind: true, status: true, officialEnd: true, executiveId: true },
  });
  const missed = rows.flatMap((r) => {
    const why = missedReason(r, now);
    return why ? [{ ...r, kind: r.kind as PersonalKind, why }] : [];
  });
  if (missed.length === 0) return [];
  const done = new Set((await prisma.reminderLog.findMany({ where: { key: { in: missed.map((m) => missedKey(m.id)) } }, select: { key: true } })).map((r) => r.key));
  return missed.filter((m) => !done.has(missedKey(m.id)));
}

/**
 * Worker job (every minute): a personal function that was missed becomes one task for the
 * executive's Primary PA, in that person's language, linked to the programme; the PA hears about it
 * on the bell (and Telegram: title and link only). Once per programme, even if it is brought back and
 * cancelled again. The programme itself is never changed.
 */
export async function runMissedFunctions(now = new Date()): Promise<number> {
  let made = 0;
  for (const m of await missedNow(now)) {
    try {
      made += await prisma.$transaction(async (tx) => {
        // Checked again here: someone may have marked it attended a moment ago.
        const p = await tx.programme.findUnique({ where: { id: m.id }, select: { id: true, title: true, kind: true, status: true, officialEnd: true, executiveId: true, executive: { select: { name: true, designation: true } } } });
        const why = p ? missedReason(p, now) : null;
        if (!p || !why) return 0;
        const claimed = await tx.reminderLog.createMany({ data: [{ key: missedKey(p.id) }], skipDuplicates: true });
        if (claimed.count === 0) return 0;
        const firstPrimary = await tx.executiveAssignment.findFirst({
          // Someone who can sign in: not blocked, not deleted, and not a staff member who left.
          where: { executiveId: p.executiveId, role: "PRIMARY", user: { role: { in: ["pa", "admin"] }, deletedAt: null, ...notBanned, NOT: { staffMember: { is: { active: false } } } } },
          orderBy: { createdAt: "asc" },
          select: { user: { select: { id: true, locale: true } } },
        });
        // A private programme the Primary PA may not see: the task is left unassigned, so only the
        // Admins (and the people chosen for it) see it (src/server/programme-privacy.ts).
        const primary = firstPrimary && (await whoSees(p.id, [firstPrimary.user.id], tx)).length > 0 ? firstPrimary : null;
        const locale = isLocale(primary?.user.locale) ? primary.user.locale : DEFAULT_LOCALE;
        const w = dictionaryFor(locale).messages.missed;
        const title = oneLine(p.title).slice(0, 150);
        const dueAt = followUpDue(p.officialEnd, now);
        const task = await tx.task.create({
          data: {
            title: fmt(w.task[p.kind as PersonalKind], { title }).slice(0, 200),
            description: fmt(w.detail, { executive: executiveLabel(p.executive), title, day: longDay(p.officialEnd, locale), why: w.why[why] }),
            priority: "MEDIUM",
            dueAt,
            assigneeId: primary?.user.id ?? null,
            programmeId: p.id,
          },
          select: { id: true },
        });
        await audit(tx, { actorId: null, action: "task.create", entityType: "task", entityId: task.id, summary: `Task made for a missed ${p.kind.toLowerCase()} (${why}): “${title}”`, data: { programmeId: p.id, why, assigned: Boolean(primary) } });
        if (primary) {
          await notify(tx, [primary.user.id], {
            kind: "task.new",
            href: "/tasks",
            say: (t, l) => ({ title: t.messages.missed.title, body: fmt(t.messages.missed.body, { executive: executiveLabel(p.executive), title, due: shortDay(dueAt, l) }) }),
          });
        }
        return 1;
      });
    } catch (err) {
      console.error("Missed-function task failed:", err instanceof Error ? err.message : err);
    }
  }
  return made;
}

/** Dry run: the tasks that would be made at `now` (nothing is written). */
export async function previewMissedFunctions(now: Date) {
  return (await missedNow(now)).map((m) => ({ kind: "missed", text: `Missed ${m.kind.toLowerCase()} (${m.why}): ${m.title}`, alreadySent: false }));
}
