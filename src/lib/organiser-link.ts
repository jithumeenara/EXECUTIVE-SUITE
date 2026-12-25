// The one-time link for an organiser (DECISIONS 20). Pure: rules shared by the pages and the server.
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, dmy } from "@/i18n/format";
import { KINDS, type Kind } from "@/lib/programme-rules";
import { istDateKey, toInputDateTime } from "@/lib/time";

/** How long a link may work, in minutes. */
export const VALID_FOR = [15, 20, 60, 1440] as const;
export const FIRST_VALID = 20;
export const isValidFor = (n: number): boolean => (VALID_FOR as readonly number[]).includes(n);

/** Sends (also refused ones) one link takes, so that it cannot be used to try things out. */
export const TRIES = 30;
/** Up to this try a map link in the place field is looked up. */
export const MAP_TRIES = 6;
/** Links one login can have open at the same time. */
export const OPEN_LINKS = 20;
/** An organiser never sends a private programme. */
export const ORGANISER_KINDS = KINDS.filter((k): k is Exclude<Kind, "private"> => k !== "private");
export type OrganiserKind = (typeof ORGANISER_KINDS)[number];
export const isOrganiserKind = (v: unknown): v is OrganiserKind => (ORGANISER_KINDS as readonly unknown[]).includes(v);

/** base64url of 24 random bytes. */
export const isToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{32}$/.test(v);

export type LinkState = "open" | "used" | "over";
export function linkState(l: { usedAt: Date | null; endedAt: Date | null; expiresAt: Date }, now: Date): LinkState {
  if (l.usedAt) return "used";
  return l.endedAt || l.expiresAt.getTime() <= now.getTime() ? "over" : "open";
}

/** "10:48 am", with the day when it is not today. */
export function untilText(until: Date, now: Date, locale: string, t: Dictionary): string {
  const [day, time] = toInputDateTime(until).split("T");
  const clock = clockWords(time, locale, { am: t.prog.am, pm: t.prog.pm, parts: t.dayPart });
  return day === istDateKey(now) ? clock : `${dmy(day).slice(0, 5)} ${clock}`;
}

/** What a stranger typed: no control signs and none that turn the writing direction around. */
export const plainText = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ") : "");
