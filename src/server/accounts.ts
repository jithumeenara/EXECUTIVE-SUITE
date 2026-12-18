import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import type { CurrentUser } from "@/lib/authz";
import { ROLE_LABELS, canManageAccount, type Role } from "@/lib/permissions";
import { dropTelegramLink } from "@/server/telegram/links";

// Account limits for Admins (Lead PA), deleting an account, and extra rights a Global Administrator
// gives. Server-only helpers; the Server Actions in src/app/(app)/settings/actions.ts call them.

/** Deleted accounts get an address here (".invalid" never receives mail); nobody may sign up with it. */
export const DELETED_EMAIL_DOMAIN = "deleted.invalid";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = typeof prisma | Tx;

// ── Limits ──────────────────────────────────────────────────
// Only Admins (Lead PA) are limited; a Global Administrator is not. A limit of null means none.

export interface LimitUse {
  createLimit: number | null;
  deleteLimit: number | null;
  created: number;
  deleted: number;
}

export async function limitUse(userId: string, db: Db = prisma): Promise<LimitUse> {
  const row = await db.accountLimit.findUnique({ where: { userId }, select: { createLimit: true, deleteLimit: true, created: true, deleted: true } });
  return row ?? { createLimit: null, deleteLimit: null, created: 0, deleted: 0 };
}

/** Left to use, or null when there is no limit. */
export const remaining = (limit: number | null, used: number) => (limit === null ? null : Math.max(0, limit - used));

const limited = (actor: Pick<CurrentUser, "role">) => actor.role === "admin";

/**
 * Takes one "create" (an account or an invitation) from the Admin's limit, atomically: two requests
 * at the same moment cannot both take the last one. Throws when the limit is used up.
 */
export async function takeCreate(actor: Pick<CurrentUser, "id" | "role">, db: Db = prisma): Promise<void> {
  if (!limited(actor)) return;
  const rows = await db.$queryRaw<{ created: number }[]>`
    INSERT INTO "account_limits" ("userId", "created", "updatedAt") VALUES (${actor.id}, 1, now())
    ON CONFLICT ("userId") DO UPDATE SET "created" = "account_limits"."created" + 1, "updatedAt" = now()
      WHERE "account_limits"."createLimit" IS NULL OR "account_limits"."created" < "account_limits"."createLimit"
    RETURNING "created"`;
  if (rows.length === 0) throw new AuthorizationError("You have used all the accounts you may create. Contact an admin to raise your limit.");
}

/** Gives one "create" back (the account could not be made, or the invitation was cancelled unused). */
export async function giveBackCreate(userId: string | null, db: Db = prisma): Promise<void> {
  if (!userId) return;
  await db.$executeRaw`UPDATE "account_limits" SET "created" = GREATEST("created" - 1, 0), "updatedAt" = now() WHERE "userId" = ${userId}`;
}

export async function takeDelete(actor: Pick<CurrentUser, "id" | "role">, db: Db = prisma): Promise<void> {
  if (!limited(actor)) return;
  const rows = await db.$queryRaw<{ deleted: number }[]>`
    INSERT INTO "account_limits" ("userId", "deleted", "updatedAt") VALUES (${actor.id}, 1, now())
    ON CONFLICT ("userId") DO UPDATE SET "deleted" = "account_limits"."deleted" + 1, "updatedAt" = now()
      WHERE "account_limits"."deleteLimit" IS NULL OR "account_limits"."deleted" < "account_limits"."deleteLimit"
    RETURNING "deleted"`;
  if (rows.length === 0) throw new AuthorizationError("You have used all the deletions you may make. Contact an admin to raise your limit.");
}

// ── Delete ──────────────────────────────────────────────────

export interface DeleteOutcome {
  name: string;
  photoKey: string | null;
}

/**
 * Deletes an account for good. The person can no longer sign in and is gone from every list; their
 * email can be used again. Only the name stays on the row, so the audit log and the history still
 * say who did what (the audit log cannot be changed). Removed: password and sign-in data, sessions,
 * two-step secret, known devices, phone and photo, Telegram link, PA assignments, notifications,
 * extra rights and limits; tasks assigned to them become unassigned; open requests are withdrawn;
 * an executive login is unlinked from its profile. Runs inside the caller's transaction.
 */
/**
 * Serialises changes that could leave nobody as Global Administrator (delete, block, role change).
 * Held until the transaction ends; every check after it reads committed data again.
 */
export async function lockAccountChanges(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(724100001)`;
}

/** After lockAccountChanges: the actor still has the role they acted with, and may still sign in. */
export async function assertStillRole(tx: Tx, actor: Pick<CurrentUser, "id" | "role">): Promise<void> {
  const me = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true, banned: true, deletedAt: true } });
  if (!me || me.deletedAt || me.banned || me.role !== actor.role) throw new AuthorizationError("Your account changed. Sign in again.");
}

/** After lockAccountChanges: the actor is still the Global Administrator (the role may just have been handed over). */
export async function assertStillGlobalAdmin(tx: Tx, actorId: string): Promise<void> {
  const me = await tx.user.findUnique({ where: { id: actorId }, select: { role: true, banned: true, deletedAt: true } });
  if (!me || me.deletedAt || me.banned || me.role !== "superadmin") throw new AuthorizationError("Your account changed. Sign in again.");
}

/** Refuses when the target is the last active Global Administrator. Call after lockAccountChanges. */
export async function assertNotLastGlobalAdmin(tx: Tx, targetId: string, message: string): Promise<void> {
  const target = await tx.user.findUnique({ where: { id: targetId }, select: { role: true } });
  if (target?.role !== "superadmin") return;
  const others = await tx.user.count({ where: { role: "superadmin", id: { not: targetId }, deletedAt: null, OR: [{ banned: false }, { banned: null }] } });
  if (others === 0) throw new AuthorizationError(message);
}

/** Inside the locked transaction: the actor is still active with the same role, and may still manage the target. */
async function recheck(tx: Tx, actor: Pick<CurrentUser, "id" | "role">, targetId: string) {
  const [me, target] = await Promise.all([
    tx.user.findUnique({ where: { id: actor.id }, select: { role: true, banned: true, deletedAt: true } }),
    tx.user.findUnique({ where: { id: targetId }, select: { id: true, name: true, role: true, email: true, deletedAt: true } }),
  ]);
  if (!me || me.deletedAt || me.banned || me.role !== actor.role) throw new AuthorizationError("Your account changed. Sign in again.");
  if (!target) throw new AuthorizationError("Unknown user.");
  if (target.deletedAt) throw new AuthorizationError("This account was already deleted.");
  if (!canManageAccount(actor.role, target.role)) throw new AuthorizationError("You cannot change this account. Contact an admin.");
  return target;
}

export async function deleteAccount(tx: Tx, actor: Pick<CurrentUser, "id" | "role" | "name">, targetRef: { id: string }): Promise<DeleteOutcome> {
  if (targetRef.id === actor.id) throw new AuthorizationError("You cannot delete your own account.");
  await lockAccountChanges(tx);
  const target = await recheck(tx, actor, targetRef.id);
  await assertNotLastGlobalAdmin(tx, target.id, "Hand over your role to someone else first.");
  await takeDelete(actor, tx);

  const profile = await tx.staffProfile.findUnique({ where: { userId: target.id }, select: { photoKey: true } });
  const assignments = await tx.executiveAssignment.findMany({ where: { userId: target.id }, select: { role: true, executive: { select: { name: true } } } });
  await tx.session.deleteMany({ where: { userId: target.id } });
  await tx.account.deleteMany({ where: { userId: target.id } });
  await tx.twoFactor.deleteMany({ where: { userId: target.id } });
  await tx.knownDevice.deleteMany({ where: { userId: target.id } });
  await dropTelegramLink(target.id, "account deleted", actor.id, tx);
  await tx.telegramLinkCode.deleteMany({ where: { userId: target.id } });
  await tx.executiveAssignment.deleteMany({ where: { userId: target.id } });
  await tx.notification.deleteMany({ where: { userId: target.id } });
  await tx.staffProfile.deleteMany({ where: { userId: target.id } });
  await tx.accessGrant.deleteMany({ where: { userId: target.id } });
  // A staff member's login: the person stays on the Staff list, without a login.
  await tx.staffAccess.deleteMany({ where: { userId: target.id } });
  await tx.driver.updateMany({ where: { userId: target.id }, data: { userId: null } });
  await tx.accountLimit.deleteMany({ where: { userId: target.id } });
  await tx.executive.updateMany({ where: { userId: target.id }, data: { userId: null } });
  const unassigned = await tx.task.updateMany({ where: { assigneeId: target.id, status: { not: "DONE" } }, data: { assigneeId: null } });
  await tx.programmeChangeRequest.updateMany({
    where: { requestedById: target.id, status: "PENDING" },
    data: { status: "WITHDRAWN", decidedById: actor.id, decidedAt: new Date(), decisionNote: "The person who asked was removed." },
  });
  // Invitations they made, and any still open for their email, stop working.
  await tx.invitation.updateMany({ where: { OR: [{ createdById: target.id }, { email: target.email }], acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  // Password-reset and other one-time tokens issued to them.
  await tx.verification.deleteMany({ where: { value: target.id } });
  await tx.user.update({
    where: { id: target.id },
    data: {
      email: `deleted-${target.id}@${DELETED_EMAIL_DOMAIN}`,
      emailVerified: false,
      image: null,
      role: null,
      banned: true,
      banReason: "Deleted",
      twoFactorEnabled: false,
      failedSignIns: 0,
      lockedUntil: null,
      deletedAt: new Date(),
    },
  });
  const label = ROLE_LABELS[(target.role ?? "pa") as Role] ?? target.role ?? "account";
  const notes = [
    assignments.length > 0 ? `removed as PA from ${assignments.map((a) => `${a.executive.name}${a.role === "PRIMARY" ? " (primary)" : ""}`).join(", ")}` : null,
    unassigned.count > 0 ? `${unassigned.count} open task${unassigned.count === 1 ? "" : "s"} unassigned` : null,
  ].filter(Boolean);
  await audit(tx, {
    actorId: actor.id,
    action: "user.delete",
    entityType: "user",
    entityId: target.id,
    summary: `Deleted the ${label} account of ${target.name}${notes.length ? `; ${notes.join("; ")}` : ""}`,
  });
  return { name: target.name, photoKey: profile?.photoKey ?? null };
}
