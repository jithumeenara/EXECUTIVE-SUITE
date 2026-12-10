import type { Role } from "@/lib/permissions";

export type NavKey = "home" | "calendar" | "programmes" | "invitations" | "travel" | "tasks" | "venues" | "finance" | "reports" | "settings";

export interface NavItem {
  key: NavKey;
  href: string;
  label: string;
  roles: Role[];
  /** Shown in the phone/tablet bottom bar (others go under "More"). */
  primary?: boolean;
}

const ALL: Role[] = ["superadmin", "admin", "pa", "executive"];
const MANAGERS: Role[] = ["superadmin", "admin", "pa"];

export const NAV_ITEMS: NavItem[] = [
  { key: "home", href: "/", label: "Dashboard", roles: ALL, primary: true },
  { key: "calendar", href: "/calendar", label: "Calendar", roles: ALL, primary: true },
  { key: "programmes", href: "/programmes", label: "Programmes", roles: ALL, primary: true },
  { key: "travel", href: "/travel", label: "Travel", roles: ALL, primary: true },
  { key: "tasks", href: "/tasks", label: "Tasks", roles: ALL },
  { key: "invitations", href: "/invitations", label: "Invitations", roles: ALL },
  { key: "venues", href: "/venues", label: "Venues", roles: MANAGERS },
  { key: "finance", href: "/finance", label: "Finance", roles: MANAGERS },
  { key: "reports", href: "/reports", label: "Reports", roles: MANAGERS },
  { key: "settings", href: "/settings", label: "Settings", roles: ALL },
];

export function navFor(role: Role) {
  return NAV_ITEMS.filter((i) => i.roles.includes(role));
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
