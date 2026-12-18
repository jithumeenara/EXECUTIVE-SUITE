import type { Role } from "@/lib/roles";

export type NavKey = "home" | "calendar" | "finance" | "programmes" | "invitations" | "travel" | "tasks" | "venues" | "reports" | "staff" | "settings";

/** The label is the dictionary word `t.nav[key]` (EN / മ). */
export interface NavItem {
  key: NavKey;
  href: string;
  roles: Role[];
  /** The main places (phone bottom bar, top of the side bar): Today · Schedule · All programmes · Travel. Others (Tasks too) are under "More". */
  primary?: boolean;
}

const ALL: Role[] = ["superadmin", "admin", "pa", "executive"];
/** Staff logins too (a driver, a gunman…): they see what the Global Administrator allows there. */
const WITH_STAFF: Role[] = [...ALL, "staff"];
const MANAGERS: Role[] = ["superadmin", "admin", "pa"];
/** Staff lives in Settings (Global Admin and Lead PA); More links to it too. */
const STAFF_ADMINS: Role[] = ["superadmin", "admin"];

export const NAV_ITEMS: NavItem[] = [
  { key: "home", href: "/", roles: WITH_STAFF, primary: true },
  { key: "calendar", href: "/calendar", roles: WITH_STAFF, primary: true },
  { key: "programmes", href: "/programmes", roles: ALL, primary: true },
  { key: "travel", href: "/travel", roles: WITH_STAFF, primary: true },
  { key: "tasks", href: "/tasks", roles: WITH_STAFF },
  { key: "finance", href: "/finance", roles: MANAGERS },
  /** Executives and staff logins have no office money page: only their own ("Money" in the menu). */
  { key: "finance", href: "/finance/mine", roles: ["executive", "staff"] },
  { key: "staff", href: "/settings/staff", roles: STAFF_ADMINS },
  { key: "invitations", href: "/invitations", roles: ALL },
  { key: "venues", href: "/venues", roles: MANAGERS },
  { key: "reports", href: "/reports", roles: MANAGERS },
  { key: "settings", href: "/settings", roles: WITH_STAFF },
];

/** `todayOnly`: a staff login that sees only today needs no Schedule (Today shows the same). */
export function navFor(role: Role, { todayOnly = false } = {}) {
  return NAV_ITEMS.filter((i) => i.roles.includes(role) && !(todayOnly && i.key === "calendar"));
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
