import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ROLES, USER_MANAGERS, type Role } from "@/lib/permissions";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getTwoFactorPolicy } from "@/server/system-settings";

// Data Access Layer: every page, Server Action and Route Handler calls one of these.
// Server Actions are public POST endpoints, so the check must happen inside each one,
// never only in the UI or in proxy.ts.

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  twoFactorEnabled: boolean;
  /** The Global Administrator requires two-step verification for this role and it is not on yet. */
  mustSetUpTwoFactor: boolean;
}

export const TWO_FACTOR_SETUP_PATH = "/setup-two-step";

/** Roles that plan and run the schedule (everyone except the executive). */
export const MANAGERS: Role[] = ["superadmin", "admin", "pa"];
/** System configuration: Telegram bot, API keys, general settings. */
export const SYSTEM_ADMINS: Role[] = ["superadmin"];

/** The signed-in user for this request, or null. Cached for the duration of one request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user as typeof session.user & { role?: string | null; banned?: boolean | null; twoFactorEnabled?: boolean | null };
  if (u.banned) return null;
  const role = (ROLES as readonly string[]).includes(u.role ?? "") ? (u.role as Role) : null;
  if (!role) return null;
  let twoFactorEnabled = Boolean(u.twoFactorEnabled);
  if (!twoFactorEnabled) {
    // The session cookie cache can lag up to a minute after the user turns it on: ask the database.
    const fresh = await prisma.user.findUnique({ where: { id: u.id }, select: { twoFactorEnabled: true } });
    twoFactorEnabled = Boolean(fresh?.twoFactorEnabled);
  }
  const mustSetUpTwoFactor = !twoFactorEnabled && isTwoFactorRequired(await getTwoFactorPolicy(), role);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled, mustSetUpTwoFactor };
});

/**
 * Use in pages: sends visitors to the login page, people who still have to set up required
 * two-step verification to the setup page, and wrong roles to the dashboard.
 */
export async function requireUser(roles?: Role[], opts?: { allowTwoFactorSetup?: boolean }): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustSetUpTwoFactor && !opts?.allowTwoFactorSetup) redirect(TWO_FACTOR_SETUP_PATH);
  if (roles && !roles.includes(user.role)) redirect("/?denied=1");
  return user;
}

export class AuthorizationError extends Error {
  constructor(message = "You do not have permission to do this.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** Use in Server Actions and Route Handlers: throws instead of redirecting. */
export async function authorize(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthorizationError("Your session has ended. Please sign in again.");
  if (user.mustSetUpTwoFactor) throw new AuthorizationError("Turn on two-step verification before continuing.");
  if (roles && !roles.includes(user.role)) throw new AuthorizationError();
  return user;
}

export const canManage = (user: CurrentUser) => MANAGERS.includes(user.role);

/**
 * Which executives this user may see. null = all.
 * - Global Administrator, Admin (Lead PA): all executives.
 * - PA: only executives they are assigned to (primary or backup PA, Settings → Executives).
 * - Executive: only their own profile.
 */
export const visibleExecutiveIds = cache(async (user: CurrentUser): Promise<string[] | null> => {
  if (USER_MANAGERS.includes(user.role)) return null;
  if (user.role === "pa") {
    const rows = await prisma.executiveAssignment.findMany({ where: { userId: user.id }, select: { executiveId: true } });
    return rows.map((r) => r.executiveId);
  }
  const own = await prisma.executive.findMany({ where: { userId: user.id }, select: { id: true } });
  return own.map((e) => e.id);
});

/**
 * Tasks this user may see. Tasks are office-wide, but a task linked to a programme is visible only
 * to people who may see that programme's executive; anyone always sees tasks assigned to them.
 */
export async function taskScope(user: CurrentUser) {
  if (user.role === "executive") return { assigneeId: user.id };
  const ids = await visibleExecutiveIds(user);
  if (ids === null) return {};
  return { OR: [{ assigneeId: user.id }, { programmeId: null }, { programme: { executiveId: { in: ids } } }] };
}

/** Prisma `where` fragment limiting rows to visible executives. */
export async function executiveFilter(user: CurrentUser): Promise<{ executiveId?: { in: string[] } }> {
  const ids = await visibleExecutiveIds(user);
  return ids === null ? {} : { executiveId: { in: ids } };
}

/** Throws unless the user may see this executive's data. */
export async function assertExecutiveVisible(user: CurrentUser, executiveId: string) {
  const ids = await visibleExecutiveIds(user);
  if (ids !== null && !ids.includes(executiveId)) throw new AuthorizationError();
}
