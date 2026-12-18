// Encryption for personal details stored in normal tables (driver, staff and programme-contact
// phone numbers, licence numbers, the last live position).
// Same AES-256-GCM scheme and key as the System configuration secrets (secret-box.ts). Each field has
// its own associated data, so a value copied into another column will not decrypt.
// Server code only (the key is read from the environment); scripts may import it too.
import { openSecret, sealSecret } from "./secret-box";

export const FIELD = {
  segmentDriverPhone: "segment.driverPhone",
  driverPhone: "driver.phone",
  driverLicence: "driver.licence",
  userPhone: "user.phone",
  programmeContactPhone: "programme.contactPhone",
  livePosition: "live.position",
  pushBrowser: "push.browser",
} as const;
export type SealedField = (typeof FIELD)[keyof typeof FIELD];

export function sealField(value: string | null | undefined, field: SealedField): string | null {
  const v = (value ?? "").trim();
  return v ? sealSecret(v, field) : null;
}

/** The plain value, or null if empty or it cannot be decrypted (logged, never thrown at a page). */
export function openField(sealed: string | null | undefined, field: SealedField): string | null {
  if (!sealed) return null;
  try {
    return openSecret(sealed, field);
  } catch (err) {
    console.error(`Could not decrypt ${field}`, err instanceof Error ? err.name : err);
    return null;
  }
}

/** For lists: "•••• 0001" without showing the whole number. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : "••••";
}

/** The driver phone of a journey leg, decrypted. */
export const segmentPhone = (s: { driverPhoneSealed: string | null }) => openField(s.driverPhoneSealed, FIELD.segmentDriverPhone);
