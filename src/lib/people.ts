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
/** The same text, whatever its case. Prisma compares it with ILIKE, where %, _ and \\ stand for something else. */
export const sameText = (v: string) => ({ equals: v.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });

/** A registration number: trimmed, upper case, spaces folded. */
export const cleanVehicleNumber = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").toUpperCase() : "");

/** A phone as typed: digits, plus, spaces, dashes, brackets only; 5 to 20 characters. */
export const PHONE_RE = /^[+\d][\d\s()-]{4,19}$/;

/**
 * What is wrong with the phone of somebody added to the list, or null: an Indian mobile (10 digits, with or without
 * 0 or +91), a landline with its code (0…), or another country's with + in front.
 */
export function phoneProblem(v: string): "badPhone" | null {
  if (!PHONE_RE.test(v)) return "badPhone";
  const n = v.replace(/[\s()-]/g, "").replace(/^00/, "+");
  if (/(\d)\1{8}/.test(n) || n.indexOf("+", 1) > 0) return "badPhone";
  const indian = /^(?:\+?91|0)?[6-9]\d{9}$/.test(n) || /^(?:0|\+91)[1-8]\d{8,9}$/.test(n);
  return indian || (/^\+[1-9]\d{7,14}$/.test(n) && !n.startsWith("+91")) ? null : "badPhone";
}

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
/** Until which day a paper or a licence is valid: it may be over already, and run for many years. */
export function readValidUntil(v: unknown, today = todayKey()): string | null | "bad" {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  return parseDateKey(s) && s >= addDaysKey(today, -3660) && s <= addDaysKey(today, 14_610) ? s : "bad";
}
/** Warned from this many days before the last day. */
export const VALID_SOON_DAYS = 30;
/** "over" from the day after the last day, "soon" in the days before it. */
export const validState = (until: string | null | undefined, today = todayKey()): "over" | "soon" | "ok" => (!until ? "ok" : until < today ? "over" : until <= addDaysKey(today, VALID_SOON_DAYS) ? "soon" : "ok");

/** A driving licence number: upper case, spaces folded. */
export const cleanLicence = (v: unknown) => oneLine(v).toUpperCase();
export const LICENCE_RE = /^(?=.*\d)[A-Z0-9][A-Z0-9 /-]{4,24}$/;

/** Its last day has passed (India time). */
export const isOver = (untilDay: Date | null | undefined, today = todayKey()) => !!untilDay && untilDay.toISOString().slice(0, 10) < today;

/** Where the photo of somebody in the list is served (the login's when there is one, the member's for their own login); null without one. */
export function photoUrl(p: { id: string; photoKey: string | null; photoAt: Date | null; user: { photoKey: string | null; photoAt: Date | null; alertLabel: string } | null }, memberPhoto: string | null): string | null {
  if (p.user?.alertLabel === "executive") return memberPhoto;
  const has = p.user ?? p;
  return has.photoKey ? `/api/person-photo/${p.id}?v=${has.photoAt?.getTime() ?? 0}` : null;
}
