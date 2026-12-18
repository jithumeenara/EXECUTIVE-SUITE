import { SYSTEM_ADMIN_ROLES, USER_MANAGERS, type Role } from "@/lib/roles";
import type { Dictionary } from "@/i18n/dictionaries/en";

const OFFICE: Role[] = ["superadmin", "admin", "pa"];

export type SettingsKey = "profile" | "security" | "telegram" | "alerts" | "approvals" | "executives" | "users" | "staff" | "audit" | "system";

export interface SettingsItem {
  key: SettingsKey;
  href: string;
  label: string;
  desc: string;
}

export interface SettingsGroup {
  id: "account" | "admin" | "system";
  title: string;
  items: SettingsItem[];
}

/**
 * The Settings menu (desktop side menu and the phone list), in the order people need it:
 * their own account first, then the office's administration, then the system itself.
 * Only a convenience: every page checks the role again on the server.
 */
export function settingsFor(role: Role, opts: { editExecutives?: boolean }, t: Dictionary["settingsMenu"]): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      id: "account",
      title: t.groupAccount,
      // A staff login: its name and phone are on the Staff list (the office keeps them).
      items: (
        [
          { key: "profile", href: "/settings/profile", label: t.profile, desc: t.profileDesc },
          { key: "security", href: "/settings/security", label: t.security, desc: t.securityDesc },
          { key: "telegram", href: "/settings/telegram", label: t.telegram, desc: t.telegramDesc },
          { key: "alerts", href: "/settings/alerts", label: t.alerts, desc: t.alertsDesc },
          // Changes to approve, and handing the approvals over while the Primary PA is away.
          { key: "approvals", href: "/programmes/requests", label: t.approvals, desc: t.approvalsDesc },
        ] satisfies SettingsItem[]
      ).filter((i) => (role !== "staff" || i.key === "security") && (i.key !== "approvals" || OFFICE.includes(role))),
    },
  ];
  if (USER_MANAGERS.includes(role)) {
    groups.push({
      id: "admin",
      title: t.groupAdmin,
      items: [
        { key: "users", href: "/settings/users", label: t.users, desc: role === "superadmin" ? t.usersDescAll : t.usersDescAdmin },
        { key: "staff", href: "/settings/staff", label: t.staff, desc: t.staffDesc },
        { key: "executives", href: "/settings/executives", label: t.executives, desc: t.executivesDesc },
        // The audit log is the Global Administrator's alone (17 Dec 2026).
        ...(SYSTEM_ADMIN_ROLES.includes(role) ? [{ key: "audit" as const, href: "/settings/audit", label: t.audit, desc: t.auditDesc }] : []),
      ],
    });
  }
  else if (opts.editExecutives) {
    // A PA a Global Administrator allowed to edit executive details.
    groups.push({
      id: "admin",
      title: t.groupAdmin,
      items: [{ key: "executives", href: "/settings/executives", label: t.executives, desc: t.executivesDescOwn }],
    });
  }
  if (SYSTEM_ADMIN_ROLES.includes(role)) {
    groups.push({
      id: "system",
      title: t.groupSystem,
      items: [{ key: "system", href: "/settings/system", label: t.system, desc: t.systemDesc }],
    });
  }
  return groups;
}

export const isSettingsPath = (pathname: string) => pathname === "/settings" || pathname.startsWith("/settings/");
