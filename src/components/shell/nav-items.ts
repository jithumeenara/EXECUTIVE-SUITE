import type { Role } from "@/lib/permissions";

export type NavKey = "home" | "calendar" | "staff" | "finance" | "programmes" | "invitations" | "travel" | "tasks" | "venues" | "reports" | "settings";

/** The label is the dictionary word `t.nav[key]` (EN / മ). */
export interface NavItem {
  key: NavKey;
  href: string;
  roles: Role[];
  /** The main places (phone bottom bar, top of the side bar): Today · Schedule · Staff · Money. Others are under "More". */
  primary?: boolean;
}

const ALL: Role[] = ["superadmin", "admin", "pa", "executive"];
const MANAGERS: Role[] = ["superadmin", "admin", "pa"];

export const NAV_ITEMS: NavItem[] = [
  { key: "home", href: "/", roles: ALL, primary: true },
  { key: "calendar", href: "/calendar", roles: ALL, primary: true },
  { key: "staff", href: "/staff", roles: MANAGERS, primary: true },
  { key: "finance", href: "/finance", roles: MANAGERS, primary: true },
  { key: "programmes", href: "/programmes", roles: ALL },
  { key: "travel", href: "/travel", roles: ALL },
  { key: "tasks", href: "/tasks", roles: ALL },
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
