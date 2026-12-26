// Encryption for personal details kept in normal tables (contact and staff phone numbers).
// Same AES-256-GCM scheme and key as the System configuration secrets (secret-box.ts). Each field
// has its own associated data, so a value copied into another column will not decrypt.
// Server code only (the key is read from the environment).
import { openSecret, sealSecret } from "./secret-box";

export const FIELD = {
  programmeContactPhone: "programme.contactPhone",
  personPhone: "person.phone",
  licence: "person.licence",
  ticket: "trip_leg.ticket",
  pickupPhone: "trip_leg.pickupPhone",
  ridePhone: "trip_leg.rideArrangerPhone",
  rideAnswer: "ride_link.answer",
  officerPhone: "officer.phone",
  pushBrowser: "push.browser",
  livePlace: "telegram_link.place",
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

export { telDigits } from "./tel";
