// People and vehicles (pure): roles, cleaning of what was typed.

import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";

export const PERSON_ROLES = ["driver", "gunman", "pa", "photographer", "staff", "other"] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];
export const isPersonRole = (v: unknown): v is PersonRole => typeof v === "string" && (PERSON_ROLES as readonly string[]).includes(v);

/** One line without control or direction characters (the two joiners Malayalam needs stay). */
export const oneLine = (v: unknown) => (typeof v === "string" ? v.replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ") : "");

/** A name needs at least one letter. */
export const cleanPersonName = (v: unknown) => {
  const name = oneLine(v);
  return /\p{L}/u.test(name) ? name : "";
};
export const cleanVehicleName = oneLine;

/** A registration number: trimmed, upper case, spaces folded. */
export const cleanVehicleNumber = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").toUpperCase() : "");

/** A phone as typed: digits, plus, spaces, dashes, brackets only; 5 to 20 characters. */
export const PHONE_RE = /^[+\d][\d\s()-]{4,19}$/;

export const cleanDesignation = oneLine;
export const DESIGNATION_MAX = 80;

/** A day "YYYY-MM-DD" as the database's date. */
export const dayDate = (key: string) => new Date(`${key}T00:00:00Z`);
/** The last day of something temporary: null for none, "bad" when over, unreadable or more than two years away. */
export function readUntil(v: unknown, today = todayKey()): string | null | "bad" {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  return parseDateKey(s) && s >= today && s <= addDaysKey(today, 731) ? s : "bad";
}
/** Its last day has passed (India time). */
export const isOver = (untilDay: Date | null | undefined, today = todayKey()) => !!untilDay && untilDay.toISOString().slice(0, 10) < today;

/** Where the photo of somebody in the list is served (the login's when there is one); null without one. */
export function photoUrl(p: { id: string; photoKey: string | null; photoAt: Date | null; user: { photoKey: string | null; photoAt: Date | null } | null }): string | null {
  const has = p.user ?? p;
  return has.photoKey ? `/api/person-photo/${p.id}?v=${has.photoAt?.getTime() ?? 0}` : null;
}
