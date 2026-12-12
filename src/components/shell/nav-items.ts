import type { Role } from "@/lib/permissions";

export type NavKey = "home" | "calendar" | "finance" | "programmes" | "invitations" | "travel" | "tasks" | "venues" | "reports" | "staff" | "settings";

/** The label is the dictionary word `t.nav[key]` (EN / മ). */
export interface NavItem {
  key: NavKey;
  href: string;
  roles: Role[];
  /** The main places (phone bottom bar, top of the side bar): Today · Schedule · Travel · Tasks. Others are under "More". */
  primary?: boolean;
}

const ALL: Role[] = ["superadmin", "admin", "pa", "executive"];
const MANAGERS: Role[] = ["superadmin", "admin", "pa"];
/** Staff lives in Settings (Global Admin and Lead PA); More links to it too. */
const STAFF_ADMINS: Role[] = ["superadmin", "admin"];

export const NAV_ITEMS: NavItem[] = [
  { key: "home", href: "/", roles: ALL, primary: true },
  { key: "calendar", href: "/calendar", roles: ALL, primary: true },
  { key: "travel", href: "/travel", roles: ALL, primary: true },
  { key: "tasks", href: "/tasks", roles: ALL, primary: true },
  { key: "finance", href: "/finance", roles: MANAGERS },
  { key: "staff", href: "/settings/staff", roles: STAFF_ADMINS },
  { key: "programmes", href: "/programmes", roles: ALL },
  { key: "invitations", href: "/invitations", roles: ALL },
  { key: "venues", href: "/venues", roles: MANAGERS },
  { key: "reports", href: "/reports", roles: MANAGERS },
  { key: "settings", href: "/settings", roles: ALL },
];

export function navFor(role: Role) {
  return NAV_ITEMS.filter((i) => i.roles.includes(role));
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
