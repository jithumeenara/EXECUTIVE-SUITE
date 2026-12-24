// Programme rules (REBUILD.md sections 10 and 11). Pure; Server Actions and pages use them.
// Official times are never changed by the app: postponing makes a new programme on the new day.
import type { Status } from "@/components/ui/status";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { PlanStatus } from "@/lib/conflicts";
import { parseDateKey, parseISTDateTime, toInputDateTime } from "@/lib/time";

type Say = keyof Dictionary["refusals"];

export const KINDS = ["official", "wedding", "birthday", "function", "private"] as const;
export type Kind = (typeof KINDS)[number];
export const isKind = (v: unknown): v is Kind => typeof v === "string" && (KINDS as readonly string[]).includes(v);

/** What is stored. "Over, not marked" is never stored: it comes from the clock. */
export const STORED = ["planned", "attended", "missed", "cancelled", "postponed"] as const;
export type Stored = (typeof STORED)[number];

interface Timed {
  status: string;
  startsAt: Date;
  endsAt: Date;
}

/** The colour and sign a programme shows: done, next, ask (over, not marked), no, put. */
export function shownStatus(p: Timed, now: Date): Status {
  switch (p.status) {
    case "attended":
      return "done";
    case "missed":
    case "cancelled":
      return "no";
    case "postponed":
      return "put";
    default:
      return p.endsAt.getTime() <= now.getTime() ? "ask" : "next";
  }
}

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
  end: string;
  startsAt: Date;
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

export function checkProgramme(input: Record<string, unknown>): ProgrammeCheck {
  const kind = input.kind;
  if (!isKind(kind)) return { ok: false, say: "invalid", fields: ["kind"] };
  const title = text(input.title, 200);
  if (!title) return { ok: false, say: "titleMissing", fields: ["title"] };
  const date = text(input.date, 10);
  if (!parseDateKey(date)) return { ok: false, say: "dateMissing", fields: ["date"] };
  const start = text(input.start, 5);
  if (!TIME.test(start)) return { ok: false, say: "timeMissing", fields: ["start"] };
  const end = text(input.end, 5);
  if (!TIME.test(end)) return { ok: false, say: "timeMissing", fields: ["end"] };
  if (end <= start) return { ok: false, say: "timesOrder", fields: ["end"] };
  const startsAt = parseISTDateTime(`${date}T${start}`);
  const endsAt = parseISTDateTime(`${date}T${end}`);
  if (!startsAt || !endsAt) return { ok: false, say: "dateMissing", fields: ["date"] };
  const contactPhone = text(input.contactPhone, 40);
  if (contactPhone && !isPhone(contactPhone)) return { ok: false, say: "phoneInvalid", fields: ["contactPhone"] };
  return {
    ok: true,
    value: {
      kind,
      title,
      date,
      start,
      end,
      startsAt,
      endsAt,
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
  if (choice === "attended") return now.getTime() < p.startsAt.getTime() ? { ok: false, say: "notStarted" } : { ok: true, status: "attended" };
  return { ok: true, status: now.getTime() < p.startsAt.getTime() ? "cancelled" : "missed" };
}

/** The same clock times on another day, for the new programme a postponement makes. */
export function postponeTo(p: Timed, day: string): { ok: true; startsAt: Date; endsAt: Date } | { ok: false; say: Say } {
  if (p.status !== "planned") return { ok: false, say: "invalid" };
  if (!parseDateKey(day)) return { ok: false, say: "dateMissing" };
  const from = toInputDateTime(p.startsAt);
  if (from.slice(0, 10) === day) return { ok: false, say: "sameDay" };
  const length = p.endsAt.getTime() - p.startsAt.getTime();
  const startsAt = parseISTDateTime(`${day}T${from.slice(11)}`);
  if (!startsAt) return { ok: false, say: "dateMissing" };
  // The length stays the same, also for one that runs past midnight.
  return { ok: true, startsAt, endsAt: new Date(startsAt.getTime() + length) };
}
