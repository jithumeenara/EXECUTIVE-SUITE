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
  // Staff logins have no bot (their chat, if any, only receives messages as staff without a login).
  if (!role || role === "staff" || user.banned) return null;
  if (!user.twoFactorEnabled && isTwoFactorRequired(policy, role)) return null;
  return role;
}

/**
 * Removes a person's Telegram link (a staff member's chat too), any unused link codes and any waiting phone-share request. Called whenever their access is
 * reset (password changed or reset, signed out everywhere, role changed, blocked, two-step reset),
 * so a chat linked from a stolen session does not outlive the reset. Returns true if a link was removed.
 * `staffChat` false: only this one chat is gone, the access itself was not reset.
 */
export async function dropTelegramLink(userId: string, why: string, actorId: string | null = userId, tx: Tx = prisma, staffChat = true): Promise<boolean> {
  await tx.telegramLinkCode.deleteMany({ where: { userId, usedAt: null } });
  await tx.telegramLinkRequest.deleteMany({ where: { userId } });
  const res = await tx.telegramLink.deleteMany({ where: { userId } });
  // A staff member's chat gets their days and can mark their trips: it ends with the rest.
  const staff = staffChat ? await tx.driverTelegramLink.deleteMany({ where: { driver: { userId } } }) : { count: 0 };
  // Access reset: the browsers turned on for phone alerts go too (they are asked again after sign-in).
  if (staffChat) await tx.pushSubscription.deleteMany({ where: { userId } });
  if (res.count + staff.count === 0) return false;
  await audit(tx, { actorId, action: "telegram.unlink", entityType: "user", entityId: userId, summary: `Telegram unlinked (${why})` });
  return true;
}

/**
 * Inside a transaction: one link change per chat at a time (code link, phone share, confirmation),
 * so a chat never ends up linked to two people. Hold it before deleting or creating a link.
 */
export async function lockTelegramChat(tx: Tx, chatId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(724100003, hashtext(${chatId}))`;
}

/** How long a phone-share request waits for the person to confirm it with their password. */
export const LINK_REQUEST_MINUTES = 10;
