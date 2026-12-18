// The role names and groups, without words or the sign-in library, so screens in the browser can
// use them (src/lib/permissions.ts re-exports them for the server). Labels live in the dictionaries.

export const ROLES = ["superadmin", "admin", "pa", "executive", "staff"] as const;
export type Role = (typeof ROLES)[number];

/**
 * Every role, staff logins included. Pages and actions a staff login may use name this list;
 * requireUser()/authorize() with no list let in every role EXCEPT staff (closed by default).
 */
export const EVERYONE: Role[] = [...ROLES];
/** Every role except staff logins: the default of requireUser()/authorize(). */
export const NOT_STAFF: Role[] = ROLES.filter((r) => r !== "staff");

/** Roles that may manage user accounts at all. */
export const USER_MANAGERS: Role[] = ["superadmin", "admin"];
/** System configuration and the audit log: one role only (enforced by requireUser/authorize). */
export const SYSTEM_ADMIN_ROLES: Role[] = ["superadmin"];
