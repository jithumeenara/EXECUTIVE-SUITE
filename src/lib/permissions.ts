// Role definitions shared by server code and the UI.
//
// Four roles, highest first:
//   superadmin  Global Administrator: system configuration (Telegram bot, API keys, general
//               settings), every account including other administrators. Full access.
//   admin       Admin (Lead PA): the main PA. Everything a PA does, plus PA and Executive
//               accounts, executive profiles and the audit log. No system configuration.
//   pa          Personal Assistant: plans and runs the executive's day.
//   executive   Sees their own schedule and can report programme status.
//
// Better Auth's admin plugin uses this access-control object only when our own Server Actions
// call auth.api.* for user management. Its HTTP endpoints (/api/auth/admin/*) are blocked in
// src/app/api/auth/[...all]/route.ts, so the role hierarchy below cannot be bypassed.
// Day-to-day permissions are checked by authorize() in src/lib/authz.ts.
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

export const ac = createAccessControl({ ...defaultStatements } as const);

// No impersonation and no deletion through Better Auth for anyone. Deleting an account happens
// only in our Server Action (src/server/accounts.ts), which keeps the row and the name so the
// audit log keeps its references.
const manageUsers = {
  user: ["create", "list", "set-role", "ban", "set-password", "get", "update"],
  session: ["list", "revoke"],
} as const;

export const superadminRole = ac.newRole(manageUsers);
export const adminRole = ac.newRole(manageUsers);
export const paRole = ac.newRole({ user: [], session: [] });
export const executiveRole = ac.newRole({ user: [], session: [] });

export const ROLES = ["superadmin", "admin", "pa", "executive"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: "Global Administrator",
  admin: "Admin (Lead PA)",
  pa: "Personal Assistant",
  executive: "Executive",
};

export const ROLE_HINTS: Record<Role, string> = {
  superadmin: "System configuration (Telegram, API keys), all accounts, full access.",
  admin: "The main PA: all PA work, plus PA and Executive accounts and the audit log.",
  pa: "Plans programmes, travel, tasks and finance.",
  executive: "Sees their own schedule and reports programme status.",
};

/** Roles that may manage user accounts at all. */
export const USER_MANAGERS: Role[] = ["superadmin", "admin"];
/** System configuration: the Global Administrator only (enforced by requireUser/authorize). */
export const SYSTEM_ADMIN_ROLES: Role[] = ["superadmin"];

/**
 * Which roles this user may give to an account. There is only ONE Global Administrator: that role
 * is never given here, only handed over (Settings → Users → a person → Make Global Administrator).
 */
export function assignableRoles(actor: Role): Role[] {
  if (actor === "superadmin") return ["admin", "pa", "executive"];
  if (actor === "admin") return ["pa", "executive"];
  return [];
}

/** True when `actor` may change an account that currently has `target` role. */
export function canManageAccount(actor: Role, target: string | null | undefined): boolean {
  if (actor === "superadmin") return (ROLES as readonly string[]).includes(target ?? "");
  return (assignableRoles(actor) as string[]).includes(target ?? "");
}
