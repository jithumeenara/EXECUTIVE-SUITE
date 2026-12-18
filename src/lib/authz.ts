import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { NOT_STAFF, ROLES, SYSTEM_ADMIN_ROLES, type Role } from "@/lib/permissions";
import { loginOver, type StaffAccessView } from "@/lib/staff-access";
import { istDateKey } from "@/lib/time";
import { executiveIdsFor } from "@/server/visibility";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { AuthorizationError } from "@/lib/authz-error";
import { fullWhere } from "@/server/programme-privacy";

// Data Access Layer: every page, Server Action and Route Handler calls one of these.
// Server Actions are public POST endpoints, so the check must happen inside each one,
// never only in the UI or in proxy.ts.

export interface CurrentUser {
  /** May add and edit executive profiles (Global Administrator, or granted). */
  canEditExecutives: boolean;
  id: string;
  name: string;
  email: string;
  role: Role;
  twoFactorEnabled: boolean;
  /** The Global Administrator requires two-step verification for this role and it is not on yet. */
  mustSetUpTwoFactor: boolean;
  /** Role "staff" only: what this login may see and do (null for every other role). */
  staff: StaffAccessView | null;
}

export const TWO_FACTOR_SETUP_PATH = "/setup-two-step";

/** Roles that plan and run the schedule (everyone except the executive). */
export const MANAGERS: Role[] = ["superadmin", "admin", "pa"];
/** System configuration: Telegram bot, API keys, general settings. */
export const SYSTEM_ADMINS: Role[] = SYSTEM_ADMIN_ROLES;

/** The signed-in user for this request, or null. Cached for the duration of one request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user;
  // The session cookie cache can lag up to a minute: role, block, delete and two-step verification
  // are read from the database on every request, so a change takes effect at once.
  const fresh = await prisma.user.findUnique({
    where: { id: u.id },
    select: {
      role: true,
      banned: true,
      deletedAt: true,
      twoFactorEnabled: true,
      grants: { select: { kind: true } },
      staffMember: { select: { id: true, active: true } },
      staffAccess: { select: { range: true, travel: true, markTrips: true, markProgrammes: true, seeContacts: true, validUntil: true, executives: { select: { executiveId: true } } } },
    },
  });
  if (!fresh || fresh.banned || fresh.deletedAt) return null;
  const role = (ROLES as readonly string[]).includes(fresh.role ?? "") ? (fresh.role as Role) : null;
  if (!role) return null;
  // A staff member who no longer works here (Settings → Staff → not active) cannot use their login.
  if (fresh.staffMember && !fresh.staffMember.active) return null;
  // A staff login without its access row sees nothing (no executives); one given until a day ends by itself.
  const a = fresh.staffAccess;
  if (role === "staff" && loginOver(a?.validUntil, new Date())) return null;
  const staff: StaffAccessView | null =
    role !== "staff"
      ? null
      : {
          driverId: fresh.staffMember?.id ?? null,
          range: a?.range ?? "TODAY",
          until: a?.validUntil ? istDateKey(a.validUntil) : null,
          travel: a?.travel ?? "OWN",
          markTrips: a?.markTrips ?? false,
          markProgrammes: a?.markProgrammes ?? false,
          seeContacts: a?.seeContacts ?? false,
          executiveIds: a?.executives.map((e) => e.executiveId) ?? [],
        };
  const twoFactorEnabled = Boolean(fresh.twoFactorEnabled);
  const mustSetUpTwoFactor = !twoFactorEnabled && isTwoFactorRequired(await getTwoFactorPolicy(), role);
  // Executive profiles: the Global Administrator, and people a Global Administrator named (src/server/accounts.ts).
  const canEditExecutives = role === "superadmin" || (role !== "executive" && fresh.grants.some((g) => g.kind === "EDIT_EXECUTIVES"));
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled, mustSetUpTwoFactor, canEditExecutives, staff };
});

/**
 * Use in pages: sends visitors to the login page, people who still have to set up required
 * two-step verification to the setup page, and wrong roles to the dashboard.
 * Without a list every role but "staff" may enter: a page a staff login may use names EVERYONE.
 */
export async function requireUser(roles: Role[] = NOT_STAFF, opts?: { allowTwoFactorSetup?: boolean }): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustSetUpTwoFactor && !opts?.allowTwoFactorSetup) redirect(TWO_FACTOR_SETUP_PATH);
  if (!roles.includes(user.role)) redirect("/?denied=1");
  return user;
}

export { AuthorizationError };
/** Every role, staff logins included (pages and actions a staff login may use). */
export { EVERYONE } from "@/lib/permissions";

/** Use in Server Actions and Route Handlers: throws instead of redirecting. Same default as requireUser. */
export async function authorize(roles: Role[] = NOT_STAFF): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthorizationError("Your session has ended. Please sign in again.");
  if (user.mustSetUpTwoFactor) throw new AuthorizationError("Turn on two-step verification before continuing.");
  if (!roles.includes(user.role)) throw new AuthorizationError();
  return user;
}

export const canManage = (user: CurrentUser) => MANAGERS.includes(user.role);

/**
 * Which executives this user may see. null = all.
 * - Global Administrator, Admin (Lead PA): all executives.
 * - PA: only executives they are assigned to (primary or backup PA, Settings → Executives).
 * - Executive: only their own profile.
 */
export const visibleExecutiveIds = cache(async (user: CurrentUser): Promise<string[] | null> => executiveIdsFor(user));

/**
 * Tasks this user may see. Tasks are office-wide, but a task linked to a programme is visible only
 * to people who may see that programme's executive; anyone always sees tasks assigned to them.
 */
export async function taskScope(user: CurrentUser) {
  if (user.role === "executive" || user.role === "staff") return { assigneeId: user.id };
  const ids = await visibleExecutiveIds(user);
  if (ids === null) return {};
  // A task of a private programme shows only to those who see the programme whole (or to its assignee).
  return { OR: [{ assigneeId: user.id }, { programmeId: null }, { programme: { executiveId: { in: ids }, ...fullWhere(user) } }] };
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
