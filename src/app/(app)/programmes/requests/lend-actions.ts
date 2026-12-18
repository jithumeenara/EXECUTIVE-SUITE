"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { daysProblem, mayEndLending, mayLend, overlaps } from "@/lib/approval-delegation";
import { errorState, uuid, type FormState } from "@/lib/forms";
import { formatDate, parseDateKey, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { signedName } from "@/lib/hidden-admin";
import { shortDate } from "@/i18n/dates";
import { getDictionary } from "@/i18n/server";
import { isPrimaryPa } from "@/server/change-requests";
import { notify } from "@/server/notices";
import { executiveLabel } from "@/lib/executive-label";

const key = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Hands the right to approve one executive's changes and money to one of its backup PAs for some
 * whole IST days. Only the Global Admin, a Lead PA or that executive's Primary PA; never lent on.
 * Two hand-overs of one executive never share a day (checked under a lock on the executive).
 */
export async function lendApprovals(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).programmes.lend;
    const parsed = z
      .object({ executiveId: uuid, userId: z.string().min(1).max(100), from: z.string().max(10), until: z.string().max(10) })
      .safeParse({ executiveId: String(formData.get("executiveId") ?? "").toLowerCase(), userId: formData.get("userId") ?? "", from: formData.get("from") ?? "", until: formData.get("until") ?? "" });
    if (!parsed.success) return { error: t.errors.notBackup, fieldErrors: { userId: t.errors.notBackup } };
    const { executiveId, userId, from, until } = parsed.data;
    await assertExecutiveVisible(user, executiveId);
    if (!mayLend({ role: user.role, isPrimary: await isPrimaryPa(user, executiveId) })) return { error: t.errors.notAllowed };
    const problem = daysProblem(from, until, todayKey());
    if (problem) return { error: t.errors[problem], fieldErrors: { [problem === "order" || problem === "long" ? "until" : "from"]: t.errors[problem] } };
    if (userId === user.id) return { error: t.errors.notBackup, fieldErrors: { userId: t.errors.notBackup } };

    const out = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`lend:${executiveId}`}, 0))`;
      // Read again under the lock: the person is a backup PA of this executive now, and not blocked.
      const backup = await tx.executiveAssignment.findFirst({
        where: { executiveId, userId, role: "BACKUP", user: { role: "pa", deletedAt: null, OR: [{ banned: false }, { banned: null }] } },
        select: { user: { select: { name: true } }, executive: { select: { name: true, designation: true } } },
      });
      if (!backup) return { error: t.errors.notBackup, fieldErrors: { userId: t.errors.notBackup } } as FormState;
      // A hand-over to someone who is no longer a backup PA here, or is blocked, is not in force: it does not count.
      const others = await tx.approvalDelegation.findMany({
        where: { executiveId, endedAt: null, endsOn: { gte: parseDateKey(todayKey())! }, user: { role: "pa", deletedAt: null, OR: [{ banned: false }, { banned: null }] } },
        select: { userId: true, startsOn: true, endsOn: true, user: { select: { name: true } } },
      });
      const backups = new Set((await tx.executiveAssignment.findMany({ where: { executiveId, role: "BACKUP" }, select: { userId: true } })).map((b) => b.userId));
      const clash = others.find((o) => backups.has(o.userId) && overlaps({ startsOn: key(o.startsOn), endsOn: key(o.endsOn) }, { startsOn: from, endsOn: until }));
      if (clash) {
        return { error: fmt(t.errors.overlap, { person: clash.user.name, executive: backup.executive.name, from: formatDate(clash.startsOn), until: formatDate(clash.endsOn) }) } as FormState;
      }
      const row = await tx.approvalDelegation.create({ data: { executiveId, userId, startsOn: parseDateKey(from)!, endsOn: parseDateKey(until)!, createdById: user.id } });
      await audit(tx, {
        actorId: user.id,
        action: "approval.lend",
        entityType: "executive",
        entityId: executiveId,
        summary: `Handed the approvals for ${backup.executive.name} to ${backup.user.name} from ${from} to ${until}`,
        data: { delegationId: row.id, userId, from, until },
      });
      await notify(tx, [userId], {
        kind: "approval.lend",
        severity: "info",
        href: "/programmes/requests",
        say: (d, locale) => ({
          title: fmt(d.messages.lend.title, { executive: executiveLabel(backup.executive) }),
          body: fmt(d.messages.lend.body, { name: signedName(user, d.common.anAdmin), executive: executiveLabel(backup.executive), from: shortDate(row.startsOn, locale), until: shortDate(row.endsOn, locale) }),
        }),
      });
      return { ok: true, message: fmt(t.saved, { person: backup.user.name }) } as FormState;
    });
    if (out.ok) revalidatePath("/", "layout");
    return out;
  } catch (err) {
    return errorState(err);
  }
}

/** Ends a hand-over now: anyone who may lend it for that executive, or the person who holds it. */
export async function endLending(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).programmes.lend;
    const id = uuid.safeParse(String(formData.get("id") ?? "").toLowerCase());
    if (!id.success) return { error: t.errors.gone };
    const row = await prisma.approvalDelegation.findUnique({ where: { id: id.data }, select: { id: true, executiveId: true, userId: true, endsOn: true, endedAt: true, user: { select: { name: true } }, executive: { select: { name: true } } } });
    if (!row || row.endedAt || key(row.endsOn) < todayKey()) return { error: t.errors.gone };
    if (row.userId !== user.id) await assertExecutiveVisible(user, row.executiveId);
    if (!mayEndLending({ id: user.id, role: user.role, isPrimary: await isPrimaryPa(user, row.executiveId) }, { delegateId: row.userId })) return { error: t.errors.notAllowed };
    const ended = await prisma.$transaction(async (tx) => {
      // Only the first tap ends it (a double tap or a second person changes nothing).
      const res = await tx.approvalDelegation.updateMany({ where: { id: row.id, endedAt: null }, data: { endedAt: new Date() } });
      if (res.count === 0) return false;
      await audit(tx, {
        actorId: user.id,
        action: "approval.lend.end",
        entityType: "executive",
        entityId: row.executiveId,
        summary: row.userId === user.id ? `${row.user.name} gave back the approvals for ${row.executive.name}` : `Ended ${row.user.name}'s approvals for ${row.executive.name}`,
        data: { delegationId: row.id },
      });
      return true;
    });
    if (!ended) return { error: t.errors.gone };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: (await getDictionary()).programmes.lend.ended };
}
