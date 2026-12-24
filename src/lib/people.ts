// People and vehicles (pure): roles, cleaning of what was typed.

export const PERSON_ROLES = ["driver", "gunman", "pa", "photographer", "staff", "other"] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];
export const isPersonRole = (v: unknown): v is PersonRole => typeof v === "string" && (PERSON_ROLES as readonly string[]).includes(v);

export const cleanPersonName = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

/** A registration number: trimmed, upper case, spaces folded. */
export const cleanVehicleNumber = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").toUpperCase() : "");

/** A phone as typed: digits, plus, spaces, dashes, brackets only; 5 to 20 characters. */
export const PHONE_RE = /^[+\d][\d\s()-]{4,19}$/;
