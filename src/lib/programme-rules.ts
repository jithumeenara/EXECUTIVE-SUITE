// Programme rules (REBUILD.md sections 10 and 11). Pure; Server Actions and pages use them.
// Official times are never changed by the app: postponing makes a new programme on the new day.
import type { Status } from "@/components/ui/status";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { PlanStatus } from "@/lib/conflicts";
import { spanOf } from "@/lib/day-progress";
import { isSitting } from "@/lib/kinds";
import { istDayRange, parseDateKey, parseISTDateTime, toInputDateTime } from "@/lib/time";

type Say = keyof Dictionary["refusals"];

export const KINDS = ["official", "parliament", "assembly", "wedding", "birthday", "function", "private"] as const;
export type AppKind = (typeof KINDS)[number];
export const isAppKind = (v: unknown): v is AppKind => typeof v === "string" && (KINDS as readonly string[]).includes(v);
/** One of the app's own, or the code of one the office added (src/lib/kinds.ts). */
export type Kind = string;

/** What is stored. "Over, not marked" is never stored: it comes from the clock. */
export const STORED = ["planned", "attended", "missed", "cancelled", "postponed"] as const;
export type Stored = (typeof STORED)[number];

interface Timed {
  status: string;
  startsAt: Date;
  reachAt?: Date | null;
  endsAt: Date;
  /** "Left from there" was marked. */
  overAt?: Date | null;
  trip?: { arrivedAt: Date | null } | null;
}

/** The colour and sign a programme shows: done, now (from being there until it is over), next, ask (over, not marked), no, put. */
export function shownStatus(p: Timed, now: Date): Status {
  switch (p.status) {
    case "attended":
      return "done";
    case "missed":
    case "cancelled":
      return "no";
    case "postponed":
      return "put";
    default: {
      // The same times as the moving mark on the day's line.
      const [from, to] = spanOf({ ...p, reachAt: p.reachAt ?? null });
      const t = now.getTime();
      return t >= p.endsAt.getTime() || (p.overAt && t >= to) ? "ask" : t >= from ? "now" : "next";
    }
  }
}

interface Onward {
  kind: string;
  startsAt: Date;
  reachAt?: Date | null;
  placeId: string | null;
  trip?: { departedAt: Date | null; arrivedAt: Date | null } | null;
}

/**
 * When they left for a later programme, or were there (owner, 27 Dec 2026; UPDATE10): then they are not at this
 * one any more, though nobody marked "left from there". Only for what is shown; nothing is written, so a mark
 * taken back takes this back too. Null: still here. A sitting goes on; so does one at the same place, and one
 * they came to after that mark.
 */
export function goneAt(p: Onward, list: readonly Onward[]): Date | null {
  if (isSitting(p.kind)) return null;
  const from = fromAt(p);
  const back = Math.max(p.trip?.departedAt?.getTime() ?? 0, p.trip?.arrivedAt?.getTime() ?? 0);
  let gone: Date | null = null;
  for (const q of list) {
    if (q === p || q.startsAt <= p.startsAt || (p.placeId !== null && q.placeId === p.placeId)) continue;
    const at = q.trip?.departedAt ?? q.trip?.arrivedAt ?? null;
    if (at && at >= from && at.getTime() >= back && (!gone || at < gone)) gone = at;
  }
  return gone;
}

/** How long a programme is counted for. Nobody types an end (owner, 25 Dec 2026; DECISIONS 23). */
export const ASSUMED_MINUTES = 60;

/** The time the member has to be there: what the organisers asked, or the official start. */
export const dueAt = (p: { startsAt: Date; reachAt?: Date | null }): Date => p.reachAt ?? p.startsAt;

/** From when the member is taken up by it: the earlier of the asked time and the official start. */
export const fromAt = (p: { startsAt: Date; reachAt?: Date | null }): Date => (p.reachAt && p.reachAt < p.startsAt ? p.reachAt : p.startsAt);

/** The next programme to be at: by the asked time, not by the official start. */
/** They arrived and are there now, and nobody has said by hand whether it was attended. */
export const isThere = (p: Timed & { statusAt: Date | null }, now: Date): boolean => p.status === "planned" && !p.statusAt && !p.overAt && !!p.trip?.arrivedAt && p.trip.arrivedAt <= now && shownStatus(p, now) === "now";

export function nextByDue<T extends { startsAt: Date; reachAt?: Date | null }>(list: readonly T[], now: Date): T | null {
  return list.filter((p) => dueAt(p) > now).sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime())[0] ?? null;
}

/**
 * Until when a programme is counted: an hour after the later of the official start and the asked
 * time, never past midnight. For the clash check, "now" and "attended?"; it is not shown as a time.
 */
export function assumedEnd(startsAt: Date, reachAt: Date | null): Date {
  const from = reachAt && reachAt > startsAt ? reachAt : startsAt;
  return new Date(Math.min(from.getTime() + ASSUMED_MINUTES * 60_000, istDayRange(toInputDateTime(startsAt).slice(0, 10)).end.getTime()));
}

/** A stop at one of our works takes half an hour (owner, 27 Dec 2026); it counts as a said end. */
export const VISIT_MINUTES = 30;
export const visitEnd = (startsAt: Date, reachAt: Date | null): Date => new Date((reachAt && reachAt > startsAt ? reachAt : startsAt).getTime() + VISIT_MINUTES * 60_000);

/** Somebody said its end (a sitting, "40 minutes are enough", "10 minutes more", which is later than the counted one): coming late does not make it longer. */
export const endKnown = (p: { kind: string; startsAt: Date; reachAt: Date | null; endsAt: Date; endSaid: boolean }): boolean => isSitting(p.kind) || p.endSaid || p.endsAt.getTime() > assumedEnd(p.startsAt, p.reachAt).getTime();

/** "So much longer" until then; past the midnight of its day one answer adds an hour at most ("ask me in 8 hours" is no programme until the morning). */
export function longerUntil(startsAt: Date, until: Date, now: Date): Date {
  const night = istDayRange(toInputDateTime(startsAt).slice(0, 10)).end.getTime() - 60_000;
  return new Date(Math.min(until.getTime(), Math.max(night, now.getTime() + ASSUMED_MINUTES * 60_000)));
}

/** One that ended longer ago is not where they still are. */
const JUST_OVER_MS = 30 * 60_000;

/**
 * The programme they are still at when somebody asks for more time: going on or just over, the one that ends
 * last. Null: none, also when they have left from a later one.
 */
export function stillAt<T extends { startsAt: Date; endsAt: Date; overAt: Date | null } & Partial<Onward>>(list: readonly T[], now: Date): T | null {
  const all = list.flatMap((x) => (x.kind === undefined ? [] : [{ x, o: { ...x, kind: x.kind, placeId: x.placeId ?? null } }]));
  const left = (p: T) => { const me = all.find((a) => a.x === p); return !!me && goneAt(me.o, all.filter((a) => a !== me).map((a) => a.o)) !== null; };
  const gone = (p: T) => p.overAt !== null || left(p) || list.some((x) => x !== p && x.overAt && x.startsAt >= p.startsAt && x.overAt >= p.endsAt);
  return list.filter((p) => p.startsAt <= now && p.endsAt.getTime() > now.getTime() - JUST_OVER_MS && !gone(p)).reduce<T | null>((m, p) => (!m || p.endsAt > m.endsAt ? p : m), null);
}

/** The asked time may be this many hours before or after the official start; more is a typing slip. */
export const REACH_MAX_HOURS = 6;

/** On the calendar, ഇന്ന് and in the clash check: not an invitation still to decide or one declined. */
export const onSchedule = (p: { invitation: string | null }) => p.invitation === null || p.invitation === "accepted";

/** The status the clash check works with (src/lib/conflicts.ts). */
export function planStatus(s: string): PlanStatus {
  if (s === "attended") return "COMPLETED";
  if (s === "postponed") return "POSTPONED";
  if (s === "missed" || s === "cancelled") return "CANCELLED";
  return "PLANNED";
}

export interface ProgrammeValue {
  kind: Kind;
  title: string;
  date: string;
  start: string;
  /** The time asked for by the organisers, or null: at the start. */
  reach: string | null;
  /** The end of a sitting; null for every other programme. */
  until: string | null;
  /** The member's own messages wait until the sitting is over. */
  quiet: boolean;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  place: string | null;
  contactName: string | null;
  contactPhone: string | null;
  description: string | null;
}

export type ProgrammeCheck = { ok: true; value: ProgrammeValue } | { ok: false; say: Say; fields: (keyof ProgrammeValue | "contactPhone")[] };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ").slice(0, max) : "");
const longText = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A phone as typed: digits, spaces, +, -, ( ); 6 to 15 digits. */
export function isPhone(v: string): boolean {
  if (!/^\+?[0-9 ()-]+$/.test(v)) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 6 && digits <= 15;
}

/** `kinds`: the types that may be chosen now. */
export function checkProgramme(input: Record<string, unknown>, kinds: readonly string[] = KINDS): ProgrammeCheck {
  const kind = input.kind;
  if (typeof kind !== "string" || !kinds.includes(kind)) return { ok: false, say: "invalid", fields: ["kind"] };
  const title = text(input.title, 200);
  const date = text(input.date, 10);
  const start = text(input.start, 5);
  // Everything left empty is said at once, not one after the other.
  const empty = (["title", "date", "start"] as const).filter((k) => !{ title, date, start }[k]);
  if (empty.length > 1) return { ok: false, say: "fillThese", fields: empty };
  if (!title) return { ok: false, say: "titleMissing", fields: ["title"] };
  if (!parseDateKey(date)) return { ok: false, say: "dateMissing", fields: ["date"] };
  if (!TIME.test(start)) return { ok: false, say: "timeMissing", fields: ["start"] };
  const sitting = isSitting(kind);
  const until = sitting ? text(input.until, 5) : null;
  if (until !== null && !TIME.test(until)) return { ok: false, say: "timeMissing", fields: ["until"] };
  if (until !== null && until <= start) return { ok: false, say: "endFirst", fields: ["until"] };
  const reach = sitting ? null : text(input.reach, 5) || null;
  if (reach && !TIME.test(reach)) return { ok: false, say: "timeMissing", fields: ["reach"] };
  const startsAt = parseISTDateTime(`${date}T${start}`);
  // The same time as the start says nothing more than the start.
  const reachAt = reach && reach !== start ? parseISTDateTime(`${date}T${reach}`) : null;
  if (!startsAt) return { ok: false, say: "dateMissing", fields: ["date"] };
  if (reachAt && Math.abs(reachAt.getTime() - startsAt.getTime()) > REACH_MAX_HOURS * 3_600_000) return { ok: false, say: "reachFar", fields: ["reach"] };
  const contactPhone = text(input.contactPhone, 40);
  if (contactPhone && !isPhone(contactPhone)) return { ok: false, say: "phoneInvalid", fields: ["contactPhone"] };
  return {
    ok: true,
    value: {
      kind,
      title,
      date,
      start,
      reach: reachAt ? reach : null,
      until,
      quiet: sitting && input.quiet === "1",
      startsAt,
      reachAt,
      endsAt: until ? parseISTDateTime(`${date}T${until}`)! : assumedEnd(startsAt, reachAt),
      place: text(input.place, 300) || null,
      contactName: text(input.contactName, 120) || null,
      contactPhone: contactPhone || null,
      description: longText(input.description, 2000) || null,
    },
  };
}

export type MarkChoice = "attended" | "missed" | "planned";

/**
 * What a tap on പങ്കെടുത്തു / പങ്കെടുത്തില്ല stores. Attended only once it has started; not
 * attended before the start is a cancellation. "planned" puts a marked one back.
 */
export function markAs(choice: MarkChoice, p: Timed, now: Date): { ok: true; status: Stored } | { ok: false; say: Say } {
  if (p.status === "postponed") return { ok: false, say: "postponedAlready" };
  if (choice === "planned") return { ok: true, status: "planned" };
  if (choice === "attended") return now < fromAt(p) ? { ok: false, say: "notStarted" } : { ok: true, status: "attended" };
  return { ok: true, status: now < fromAt(p) ? "cancelled" : "missed" };
}

/** The same clock times on another day, for the new programme a postponement makes. */
export function postponeTo(p: Timed, day: string): { ok: true; startsAt: Date; reachAt: Date | null; endsAt: Date } | { ok: false; say: Say } {
  if (p.status !== "planned") return { ok: false, say: "invalid" };
  if (!parseDateKey(day)) return { ok: false, say: "dateMissing" };
  const from = toInputDateTime(p.startsAt);
  if (from.slice(0, 10) === day) return { ok: false, say: "sameDay" };
  const length = p.endsAt.getTime() - p.startsAt.getTime();
  const startsAt = parseISTDateTime(`${day}T${from.slice(11)}`);
  if (!startsAt) return { ok: false, say: "dateMissing" };
  // The length stays the same, also for one that runs past midnight.
  const reachAt = p.reachAt ? new Date(startsAt.getTime() + (p.reachAt.getTime() - p.startsAt.getTime())) : null;
  return { ok: true, startsAt, reachAt, endsAt: new Date(startsAt.getTime() + length) };
}
