import "server-only";
import { prisma } from "@/lib/db";
import { audit, type Tx } from "@/lib/audit";
import { ROLES, type Role } from "@/lib/permissions";
import { isTwoFactorRequired, type TwoFactorPolicy } from "@/lib/two-factor-policy";

/**
 * The role under which a linked account may use Telegram now, or null: same rules for the bot,
 * the reminders and the forwarded alerts (valid role, not blocked, two-step policy met).
 */
export function telegramRole(user: { role: string | null; banned: boolean | null; twoFactorEnabled: boolean | null }, policy: TwoFactorPolicy): Role | null {
  const role = (ROLES as readonly string[]).includes(user.role ?? "") ? (user.role as Role) : null;
  if (!role || user.banned) return null;
  if (!user.twoFactorEnabled && isTwoFactorRequired(policy, role)) return null;
  return role;
}

/**
 * Removes a person's Telegram link and any unused link codes. Called whenever their access is
 * reset (password changed or reset, signed out everywhere, role changed, blocked, two-step reset),
 * so a chat linked from a stolen session does not outlive the reset. Returns true if a link was removed.
 */
export async function dropTelegramLink(userId: string, why: string, actorId: string | null = userId, tx: Tx = prisma): Promise<boolean> {
  await tx.telegramLinkCode.deleteMany({ where: { userId, usedAt: null } });
  const res = await tx.telegramLink.deleteMany({ where: { userId } });
  if (res.count === 0) return false;
  await audit(tx, { actorId, action: "telegram.unlink", entityType: "user", entityId: userId, summary: `Telegram unlinked (${why})` });
  return true;
}
