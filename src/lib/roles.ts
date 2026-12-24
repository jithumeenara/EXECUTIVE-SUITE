// Who may do what (REBUILD.md section 2). Pure: safe in the browser, no words, no sign-in library.
//
// Every login but one has the same office role: the same menu, buttons and permissions. The Global
// Admin ("superadmin") may do everything, plus the powers below. Hiding a control is not enough:
// every page and action of a power checks it on the server through authorize()/requireUser().

export const ROLES = ["superadmin", "office"] as const;
export type Role = (typeof ROLES)[number];

/** Things only the Global Admin may do. */
export const GA_POWERS = ["alerts", "accounts", "system", "history"] as const;
export type Power = (typeof GA_POWERS)[number];

export const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

/** May this role use this Global Admin power? Unknown roles may do nothing. */
export function may(role: Role | null | undefined, power: Power): boolean {
  return role === "superadmin" && (GA_POWERS as readonly string[]).includes(power);
}
