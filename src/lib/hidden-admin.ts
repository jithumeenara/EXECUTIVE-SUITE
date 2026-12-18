// Nobody but the Global Administrator learns that a Global Administrator exists (asked for on
// 17 Dec 2026). Their account is left out of every list, count and option shown to anybody else,
// and what they did carries no name there. Pure: the server code passes the viewer's role.

type Role = string | null | undefined;

export const GLOBAL_ADMIN_ROLE = "superadmin";
/**
 * Form value for "the person already named here, whom you may not see": a task or expense the Global
 * Administrator holds keeps them when somebody else saves it, without their id reaching the browser.
 */
export const KEEP_HIDDEN = "keep";

/** Only the Global Administrator sees the Global Administrator. */
export const seesGlobalAdmin = (viewer: Role): boolean => viewer === GLOBAL_ADMIN_ROLE;

/** Is this account the (hidden) Global Administrator? */
export const isGlobalAdmin = (role: Role): boolean => role === GLOBAL_ADMIN_ROLE;

/**
 * A condition for a list of accounts the viewer may see: put it in the query's `AND`. Accounts
 * without a role stay in (a plain `not` would drop them too).
 */
export const visibleAccounts = (viewer: Role) => (seesGlobalAdmin(viewer) ? {} : { OR: [{ role: null }, { role: { not: GLOBAL_ADMIN_ROLE } }] });

/** The name of who did something, or null when that was the Global Administrator and the viewer is not. */
export function actorName(actor: { name: string; role?: Role } | null | undefined, viewer: Role): string | null {
  if (!actor) return null;
  return isGlobalAdmin(actor.role) && !seesGlobalAdmin(viewer) ? null : actor.name;
}

/** For messages to other people (bell notices, emails): the Global Administrator signs as "an admin". */
export const signedName = (actor: { name: string; role?: Role }, anAdmin: string): string => (isGlobalAdmin(actor.role) ? anAdmin : actor.name);
