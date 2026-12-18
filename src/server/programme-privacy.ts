import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { Role } from "@/lib/roles";
import { AuthorizationError } from "@/lib/authz-error";
import { PRIVACY_ADMINS, viewFor, type Privacy, type View } from "@/lib/programme-privacy";

// Private programmes on the server: the one place that turns the rule in src/lib/programme-privacy.ts
// into database filters. Every read of programmes for a person goes through one of these.

/** The person something is read for. "system" = the worker or a check that shows nobody anything. */
export type Viewer = { id: string; role: Role; staff?: { driverId: string | null } | null };
export type PlanViewer = (Viewer & { busyTitle?: string }) | "system";

/** Statuses in which a private programme still makes the executive busy for people who may not see it. */
export const BUSY_STATUSES = ["PLANNED", "CONFIRMED", "EN_ROUTE", "ONGOING", "COMPLETED"] as const;

/** Sees every private programme of an executive they see: the Admins and the executive's own login. */
export const seesAllPrivate = (v: PlanViewer) => v === "system" || PRIVACY_ADMINS.includes(v.role) || v.role === "executive";

/** Programmes this person sees whole (Prisma `where` fragment, add to any programme query). */
export function fullWhere(v: PlanViewer): Prisma.ProgrammeWhereInput {
  if (seesAllPrivate(v)) return {};
  return { OR: [{ privacy: "OPEN" }, { access: { some: chosen(v as Viewer) } }] };
}

/** The access row that names this person: their account, or the staff row their login is linked to. */
function chosen(v: Viewer): Prisma.ProgrammeAccessWhereInput {
  const driverId = v.staff?.driverId ?? null;
  return driverId ? { OR: [{ userId: v.id }, { driverId }] } : { userId: v.id };
}

/** Programmes this person sees at least as "Busy" (everything but HIDDEN ones they were not given). */
export function shownWhere(v: PlanViewer): Prisma.ProgrammeWhereInput {
  if (seesAllPrivate(v)) return {};
  return { OR: [{ privacy: { not: "HIDDEN" } }, { access: { some: chosen(v as Viewer) } }] };
}

/** Rows linked to a programme (trips, tasks, expenses …): only when that programme is seen whole. */
export function linkedWhere(v: PlanViewer, field: "programme" | "fromProgramme" | "toProgramme" = "programme") {
  if (seesAllPrivate(v)) return {};
  const idField = `${field}Id` as const;
  return { OR: [{ [idField]: null }, { [field]: fullWhere(v) }] };
}

/** Trips: both ends must be seen whole (a trip to a private programme gives away where it is). */
export function journeyWhere(v: PlanViewer): Prisma.JourneyWhereInput {
  if (seesAllPrivate(v)) return {};
  return { AND: [linkedWhere(v, "fromProgramme"), linkedWhere(v, "toProgramme")] as Prisma.JourneyWhereInput[] };
}

/** What this person sees of one programme row that carries `privacy` and `access`. */
export function viewOf(v: PlanViewer, p: { privacy: Privacy; access?: { userId: string | null }[] }): View {
  if (v === "system") return "full";
  return viewFor(v, { privacy: p.privacy, chosenUserIds: (p.access ?? []).flatMap((a) => (a.userId ? [a.userId] : [])) });
}

/** May this person open this programme (page, edit, brief, files, actions)? Executive visibility is checked separately. */
export async function seesProgramme(v: PlanViewer, programmeId: string, db: Prisma.TransactionClient = prisma): Promise<boolean> {
  if (seesAllPrivate(v)) return true;
  const n = await db.programme.count({ where: { id: programmeId, ...fullWhere(v) } }).catch(() => 0);
  return n > 0;
}

/** Same as seesProgramme for a trip (both ends). */
export async function seesJourney(v: PlanViewer, journeyId: string, db: Prisma.TransactionClient = prisma): Promise<boolean> {
  if (seesAllPrivate(v)) return true;
  const n = await db.journey.count({ where: { id: journeyId, ...journeyWhere(v) } }).catch(() => 0);
  return n > 0;
}

/** The viewer of a page or Server Action, with "Busy" in the person's language. */
export async function pageViewer(user: Viewer): Promise<PlanViewer> {
  const { getDictionary } = await import("@/i18n/server");
  return { id: user.id, role: user.role, busyTitle: (await getDictionary()).programme.privacy.busy };
}

/** Throws as if the programme did not exist unless this person sees it whole. Use after the executive check. */
export async function assertSeesProgramme(v: PlanViewer, programmeId: string, db: Prisma.TransactionClient = prisma) {
  if (!(await seesProgramme(v, programmeId, db))) throw new AuthorizationError("This programme no longer exists.");
}

/**
 * Of these accounts, the ones who see the programme whole: who may be told about it (alerts, tasks,
 * reminders). An OPEN programme keeps everyone; a private one keeps the Admins, the executive and the
 * chosen people.
 */
export async function whoSees(programmeId: string, userIds: string[], db: Prisma.TransactionClient = prisma): Promise<string[]> {
  if (userIds.length === 0) return [];
  const p = await db.programme.findUnique({ where: { id: programmeId }, select: { privacy: true, access: { select: { userId: true } } } });
  if (!p || p.privacy === "OPEN") return userIds;
  return keepSeeing({ privacy: p.privacy, chosen: p.access.flatMap((a) => (a.userId ? [a.userId] : [])) }, userIds, db);
}

/** Same as whoSees when the programme row is already read (or already deleted). */
export async function keepSeeing(p: { privacy: Privacy; chosen: string[] }, userIds: string[], db: Prisma.TransactionClient = prisma): Promise<string[]> {
  if (p.privacy === "OPEN" || userIds.length === 0) return userIds;
  const users = await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, role: true } });
  return users.filter((u) => viewFor({ id: u.id, role: u.role as Role }, { privacy: p.privacy, chosenUserIds: p.chosen }) === "full").map((u) => u.id);
}

/** The viewer of a Telegram message: "Busy" in the chat's language ("both" = Malayalam · English). */
export const chatViewer = (user: Viewer, lang: "en" | "ml" | "both" = "en"): PlanViewer => ({
  id: user.id,
  role: user.role,
  busyTitle: lang === "en" ? "Busy" : lang === "ml" ? "തിരക്കിൽ" : "തിരക്കിൽ · Busy",
});

/** Throws as if the trip did not exist unless this person sees both of its programmes whole. */
export async function assertSeesJourney(v: PlanViewer, journeyId: string, db: Prisma.TransactionClient = prisma) {
  if (!(await seesJourney(v, journeyId, db))) throw new AuthorizationError("This trip no longer exists.");
}

/** Select for the staff rows a private programme was given to: their own row, or the row of a chosen login. */
export const STAFF_ACCESS = { privacy: true, access: { select: { driverId: true, user: { select: { staffMember: { select: { id: true } } } } } } } as const;

/** A trip: the staff rows that see both its ends whole; null = everybody (neither end is private). */
export function staffRowsSeeingTrip(j: { fromProgramme: Parameters<typeof staffRowsSeeing>[0] | null; toProgramme: Parameters<typeof staffRowsSeeing>[0] | null }): string[] | null {
  const a = j.fromProgramme ? staffRowsSeeing(j.fromProgramme) : null;
  const b = j.toProgramme ? staffRowsSeeing(j.toProgramme) : null;
  if (a === null) return b;
  if (b === null) return a;
  return a.filter((x) => b.includes(x));
}

/** The staff rows that see this programme whole; null = everybody (it is not private). */
export function staffRowsSeeing(p: { privacy: string; access: { driverId: string | null; user: { staffMember: { id: string } | null } | null }[] }): string[] | null {
  if (p.privacy === "OPEN") return null;
  return p.access.flatMap((a) => [a.driverId, a.user?.staffMember?.id ?? null].filter((x): x is string => x !== null));
}

/** Of these accounts, the ones who see both programmes of a trip whole (who may be told about it). */
export async function whoSeesJourney(journeyId: string, userIds: string[], db: Prisma.TransactionClient = prisma): Promise<string[]> {
  const j = await db.journey.findUnique({ where: { id: journeyId }, select: { fromProgrammeId: true, toProgrammeId: true } });
  let out = userIds;
  for (const pid of [j?.fromProgrammeId, j?.toProgrammeId]) if (pid) out = await whoSees(pid, out, db);
  return out;
}
