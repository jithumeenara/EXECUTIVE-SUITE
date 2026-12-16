// Who must use two-step verification (Settings → System configuration → Sign-in security).
// Set by the Global Administrator. Users it covers cannot use the app until they turn it on,
// and cannot turn it off. Codes come from any standard authenticator app (TOTP, RFC 6238):
// Google Authenticator, Microsoft Authenticator, 1Password and others.
import type { Role } from "./permissions";

export const TWO_FACTOR_POLICIES = {
  off: { label: "Nobody: each user decides", roles: [] as Role[] },
  admins: { label: "Global Admin and Admin (Lead PA)", roles: ["superadmin", "admin"] as Role[] },
  staff: { label: "Administrators and PAs", roles: ["superadmin", "admin", "pa"] as Role[] },
  all: { label: "Everyone, including executives and staff logins", roles: ["superadmin", "admin", "pa", "executive", "staff"] as Role[] },
} as const;

export type TwoFactorPolicy = keyof typeof TWO_FACTOR_POLICIES;

export function parsePolicy(value: string | null | undefined): TwoFactorPolicy {
  return value && value in TWO_FACTOR_POLICIES ? (value as TwoFactorPolicy) : "off";
}

export function isTwoFactorRequired(policy: TwoFactorPolicy, role: Role): boolean {
  return TWO_FACTOR_POLICIES[policy].roles.includes(role);
}
