import { SYSTEM_ADMIN_ROLES, USER_MANAGERS, type Role } from "@/lib/permissions";

export type SettingsKey = "profile" | "security" | "telegram" | "executives" | "users" | "audit" | "system";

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
export function settingsFor(role: Role, opts: { editExecutives?: boolean } = {}): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      id: "account",
      title: "Your account",
      items: [
        { key: "profile", href: "/settings/profile", label: "Profile", desc: "Name, photo and phone" },
        { key: "security", href: "/settings/security", label: "Sign-in and security", desc: "Password, two-step verification, signed-in devices" },
        { key: "telegram", href: "/settings/telegram", label: "Telegram", desc: "Your schedule and alerts in Telegram" },
      ],
    },
  ];
  if (USER_MANAGERS.includes(role)) {
    groups.push({
      id: "admin",
      title: "Administration",
      items: [
        { key: "users", href: "/settings/users", label: "Users and roles", desc: role === "superadmin" ? "All accounts, roles, invitations" : "PA and Executive accounts, invitations" },
        { key: "executives", href: "/settings/executives", label: "Executives", desc: "Who the schedule is for, their PAs, travel buffer" },
        { key: "audit", href: "/settings/audit", label: "Audit log", desc: "Every change, who made it and when" },
      ],
    });
  }
  else if (opts.editExecutives) {
    // A PA a Global Administrator allowed to edit executive details.
    groups.push({
      id: "admin",
      title: "Administration",
      items: [{ key: "executives", href: "/settings/executives", label: "Executives", desc: "Details of the executives you look after" }],
    });
  }
  if (SYSTEM_ADMIN_ROLES.includes(role)) {
    groups.push({
      id: "system",
      title: "System",
      items: [{ key: "system", href: "/settings/system", label: "System configuration", desc: "Organisation, Telegram bot, email, reminders, security policy" }],
    });
  }
  return groups;
}

export const isSettingsPath = (pathname: string) => pathname === "/settings" || pathname.startsWith("/settings/");
