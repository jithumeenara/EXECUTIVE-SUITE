// Private programmes: who sees what. Pure, so the pages, the server checks, the worker and the
// tests use one rule. The server applies it (src/server/programme-privacy.ts); a page never decides
// on its own.
//
// OPEN    everybody who sees the executive sees it (as before).
// BUSY    the Admins, the executive and the chosen people see it; everybody else sees only that the
//         executive is busy at that time (no title, place, people, notes or trips).
// HIDDEN  the same people see it; everybody else sees nothing at all, not even in a clash check.
import type { Role } from "@/lib/roles";

export const PRIVACY = ["OPEN", "BUSY", "HIDDEN"] as const;
export type Privacy = (typeof PRIVACY)[number];
export const isPrivacy = (v: unknown): v is Privacy => typeof v === "string" && (PRIVACY as readonly string[]).includes(v);

/** What one person sees of a programme. */
export type View = "full" | "busy" | "none";

/** Roles that always see every private programme of an executive they see (and choose the people). */
export const PRIVACY_ADMINS: readonly Role[] = ["superadmin", "admin"];
export const choosesPeople = (role: Role) => PRIVACY_ADMINS.includes(role);

/**
 * What an account sees of a programme of an executive it may already see. The executive's own login
 * only ever sees its own executive, so it sees its private programmes whole (read only).
 */
export function viewFor(viewer: { id: string; role: Role }, p: { privacy: Privacy; chosenUserIds: readonly string[] }): View {
  if (p.privacy === "OPEN") return "full";
  if (PRIVACY_ADMINS.includes(viewer.role) || viewer.role === "executive") return "full";
  if (p.chosenUserIds.includes(viewer.id)) return "full";
  return p.privacy === "BUSY" ? "busy" : "none";
}

/** What a staff member without a login (Telegram only) sees: only when chosen, or "busy". */
export function viewForStaffRow(driverId: string, p: { privacy: Privacy; chosenDriverIds: readonly string[] }): View {
  if (p.privacy === "OPEN" || p.chosenDriverIds.includes(driverId)) return "full";
  return p.privacy === "BUSY" ? "busy" : "none";
}

/** Who may be chosen: the executive's PAs (Primary or Backup) and the staff, never another executive. */
export const CHOOSABLE_ROLES: readonly Role[] = ["pa", "staff"];

/**
 * The made-up id of a "Busy" programme: shaped like a uuid, so a query handed one finds nothing
 * instead of failing, and never the real id. Pages show such a row without a link (ProgrammeLink).
 */
const BUSY_PREFIX = "00000000-0000-4000-8000-";
export const busyId = (n: number) => `${BUSY_PREFIX}${String(n).padStart(12, "0")}`;
export const isBusyId = (id: string | null | undefined) => Boolean(id?.startsWith(BUSY_PREFIX));

/**
 * The private programmes on the schedule that start before `start` on that day: a forecast for a later
 * programme (running over, travel, leave-by) passes through them, so its times say something about them.
 * Only people who see these whole are told such a time.
 */
export function privateBefore(day: { id: string; start: Date; privacy: string; status: string }[], start: Date, opts: { drafts?: boolean } = {}): string[] {
  // `drafts`: the time was worked out with drafts in the day (the leave-by reminder), so they count too.
  const off = opts.drafts ? ["CANCELLED", "POSTPONED"] : ["DRAFT", "CANCELLED", "POSTPONED"];
  return day.filter((p) => p.privacy !== "OPEN" && !off.includes(p.status) && p.start < start).map((p) => p.id);
}
