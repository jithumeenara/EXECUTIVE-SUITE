import type { Role } from "@/lib/permissions";

export type NavKey = "home" | "calendar" | "programmes" | "invitations" | "travel" | "tasks" | "venues" | "finance" | "reports" | "settings";

/** The label is the dictionary word `t.nav[key]` (EN / മ). */
export interface NavItem {
  key: NavKey;
  href: string;
  roles: Role[];
  /** Shown in the phone/tablet bottom bar (others go under "More"). */
  primary?: boolean;
}

const ALL: Role[] = ["superadmin", "admin", "pa", "executive"];
const MANAGERS: Role[] = ["superadmin", "admin", "pa"];

export const NAV_ITEMS: NavItem[] = [
  { key: "home", href: "/", roles: ALL, primary: true },
  { key: "calendar", href: "/calendar", roles: ALL, primary: true },
  { key: "programmes", href: "/programmes", roles: ALL, primary: true },
  { key: "travel", href: "/travel", roles: ALL, primary: true },
  { key: "tasks", href: "/tasks", roles: ALL },
  { key: "invitations", href: "/invitations", roles: ALL },
  { key: "venues", href: "/venues", roles: MANAGERS },
  { key: "finance", href: "/finance", roles: MANAGERS },
  { key: "reports", href: "/reports", roles: MANAGERS },
  { key: "settings", href: "/settings", roles: ALL },
];

export function navFor(role: Role) {
  return NAV_ITEMS.filter((i) => i.roles.includes(role));
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
