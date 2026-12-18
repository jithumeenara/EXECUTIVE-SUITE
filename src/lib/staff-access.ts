// What a staff login (role "staff") may see and do. Pure rules, shared by pages, actions and tests;
// the row itself is read in src/lib/authz.ts (getCurrentUser) on every request, so a change by the
// Global Administrator takes effect at once.
import { addDaysKey, istDateKey, istDayRange } from "./time";

const DAY = 24 * 3600_000;

export type ScheduleRange = "TODAY" | "TODAY_TOMORROW" | "ALL";
export type TravelScope = "OWN" | "ALL";

export interface StaffAccessView {
  /** Their Driver row (Settings → Staff): their own trips are the journeys they drive. */
  driverId: string | null;
  range: ScheduleRange;
  /** The last day of a login for a few days (IST date key): no day after it is opened. */
  until?: string | null;
  travel: TravelScope;
  markTrips: boolean;
  markProgrammes: boolean;
  seeContacts: boolean;
  executiveIds: string[];
}

export const SCHEDULE_RANGES: ScheduleRange[] = ["TODAY", "TODAY_TOMORROW", "ALL"];
/** What a staff member's login is: only what is ticked, a PA for the chosen executives, or an Admin (Lead PA). */
export const LOGIN_KINDS = ["limited", "pa", "admin"] as const;
export type LoginKind = (typeof LOGIN_KINDS)[number];
/** The role the account gets. */
export const ROLE_OF_KIND = { limited: "staff", pa: "pa", admin: "admin" } as const satisfies Record<LoginKind, string>;
export const kindOfRole = (role: string | null | undefined): LoginKind => (role === "pa" || role === "admin" ? role : "limited");

export const TRAVEL_SCOPES: TravelScope[] = ["OWN", "ALL"];

/** The last evening of a login for a few days may run past midnight: it ends at this hour (IST) the morning after. */
const ENDS_AT_HOUR = 4;

/** Is a login that was given until this day over? (No day: it has no end.) */
export function loginOver(validUntil: Date | null | undefined, now: Date): boolean {
  return Boolean(validUntil) && istDateKey(validUntil!) < istDateKey(new Date(now.getTime() - ENDS_AT_HOUR * 3600_000));
}

/** What decides the days: the range, and the login's last day if it has one. */
export type Days = ScheduleRange | Pick<StaffAccessView, "range" | "until">;

/** The IST days a staff login may see: [from, to] date keys (from null: from the first), or null for every day. */
export function rangeDays(days: Days, today: string): { from: string | null; to: string } | null {
  const { range, until } = typeof days === "string" ? { range: days, until: null } : days;
  if (range === "ALL") return until ? { from: null, to: until } : null;
  // Past midnight after the last day "today" is still that last day: the login ends in the early morning.
  const day = until && until < today ? until : today;
  const to = range === "TODAY" ? day : addDaysKey(day, 1);
  return { from: day, to: until && until < to ? until : to };
}

/** The same days as instants: start of the first day, end of the last (exclusive); null for every day. */
export function rangeWindow(range: Days, today: string): { start: Date; end: Date } | null {
  const days = rangeDays(range, today);
  if (!days) return null;
  return { start: days.from ? istDayRange(days.from).start : new Date(0), end: istDayRange(days.to).end };
}

/** May a staff login with this range see this IST day? */
export function dayAllowed(range: Days, today: string, dateKey: string): boolean {
  const days = rangeDays(range, today);
  return !days || ((!days.from || dateKey >= days.from) && dateKey <= days.to);
}

/** Does something from `start` to `end` touch the range? (An evening running past midnight still belongs to today.) */
export function periodAllowed(range: Days, today: string, start: Date, end: Date): boolean {
  const w = rangeWindow(range, today);
  return !w || (start < w.end && (start >= w.start || end > w.start));
}

type Trip = { plannedDeparture: Date; plannedArrival: Date; actualDeparture: Date | null; actualArrival: Date | null; status: string; segments: { driverId: string | null }[] };

/** Is the staff member the driver of any leg? */
export function drivesJourney(staff: StaffAccessView, j: { segments: { driverId: string | null }[] }): boolean {
  return staff.driverId !== null && j.segments.some((s) => s.driverId === staff.driverId);
}

/**
 * Which ends of a journey this driver may mark. Departed and Arrived belong to the whole journey, so
 * only the driver of the first leg says it has left, and only the driver of the last that it is there
 * (car → flight → car: the first driver must not complete it at the airport). Legs in order.
 */
export function tripEnds(staff: Pick<StaffAccessView, "driverId">, j: { segments: { driverId: string | null }[] }): { departed: boolean; arrived: boolean } {
  const drives = (s: { driverId: string | null } | undefined) => staff.driverId !== null && s?.driverId === staff.driverId;
  return { departed: drives(j.segments[0]), arrived: drives(j.segments[j.segments.length - 1]) };
}

/**
 * May this person open the journey? Everyone but a staff login: yes (the executive is checked
 * separately). A staff login: within its range, and with "own trips" only journeys they drive.
 * A trip that left yesterday and has not arrived yet stays open, so the arrival can be marked.
 */
export function journeyAllowed(staff: StaffAccessView | null, today: string, j: Trip): boolean {
  if (!staff) return true;
  if (staff.travel !== "ALL" && !drivesJourney(staff, j)) return false;
  const w = rangeWindow(staff, today);
  if (!w || periodAllowed(staff, today, j.plannedDeparture, j.plannedArrival)) return true;
  return j.status !== "CANCELLED" && j.actualDeparture !== null && j.actualArrival === null && j.plannedDeparture < w.end && j.plannedDeparture >= new Date(w.start.getTime() - DAY);
}

/** May this person open the programme? A staff login: within its range, and never a draft. */
export function programmeAllowed(staff: StaffAccessView | null, today: string, p: { officialStart: Date; officialEnd: Date; expectedEnd: Date | null; status: string }): boolean {
  if (!staff) return true;
  const end = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  return p.status !== "DRAFT" && periodAllowed(staff, today, p.officialStart, end);
}
