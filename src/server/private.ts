import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { AuthorizationError } from "@/lib/authz-error";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { PRIVATE } from "@/lib/kinds";
import type { Facts } from "@/lib/alert-due";
import { hides, readViewer, viewerKey, type Eyes } from "@/lib/private";
import { audit } from "@/server/audit";
import { nameFor } from "@/server/hidden-admin";
import { isMemberLogin } from "@/server/member";
import { notTheMember } from "@/server/member-people";

// A private programme (DECISIONS 127). Every page, action and route that opens a programme, its trip,
// tickets, files or promises asks here first; the lists cover it (`hides`).

type Db = Prisma.TransactionClient;

/** What a signed-in login may see. Read once for a page. */
export const eyesOf = cache(async (userId: string): Promise<Eyes> => {
  if (await isMemberLogin(userId)) return { whole: true, ids: new Set() };
  const rows = await prisma.programmeViewer.findMany({ where: { OR: [{ userId }, { person: { userId } }] }, select: { programmeId: true } });
  return { whole: false, ids: new Set(rows.map((r) => r.programmeId)) };
});

/** The same for whoever a message goes to. */
export async function seesIt(db: Db, programmeId: string | null | undefined, who: { userId: string | null; personId: string | null }): Promise<boolean> {
  if (!programmeId) return false;
  const p = await db.programme.findUnique({ where: { id: programmeId }, select: { kind: true } });
  if (!p) return false;
  if (p.kind !== PRIVATE) return true;
  if (who.userId && (await db.user.count({ where: { id: who.userId, active: true, alertLabel: "executive" } }))) return true;
  const mine = [...(who.userId ? [{ userId: who.userId }, { person: { userId: who.userId } }] : []), ...(who.personId ? [{ personId: who.personId }, { user: { person: { id: who.personId } } }] : [])];
  return mine.length > 0 && (await db.programmeViewer.count({ where: { programmeId, OR: mine } })) > 0;
}

const programmeOf = (facts: Facts, programmeId: string | null | undefined) => programmeId ?? (typeof facts.programmeId === "string" ? facts.programmeId : null);
/** As it is now: one may have become private after its alert was written. */
const isPrivate = async (facts: Facts, id: string | null) => !!facts.private || (isUuid(id ?? "") && (await prisma.programme.findUnique({ where: { id: id! }, select: { kind: true } }))?.kind === PRIVATE);

/** An alert's facts for one reader: of a private programme they do not see, neither where it is nor how one gets there. */
export async function factsFor(facts: Facts, programmeId: string | null | undefined, who: { userId: string | null; personId: string | null }): Promise<Facts> {
  const id = programmeOf(facts, programmeId);
  if (!(await isPrivate(facts, id))) return facts;
  return (await seesIt(prisma, id, who)) ? { ...facts, private: true, seen: true } : { ...facts, private: true, seen: false, place: null, leg: null, legAt: null, leaveBy: null };
}

/** Every login that sees it, the MP or MLA's too: for a word about its promises. */
export async function loginsSeeing(db: Db, programmeId: string): Promise<string[]> {
  const rows = await db.user.findMany({ where: { active: true, OR: [{ alertLabel: "executive" }, { seesPrivate: { some: { programmeId } } }, { person: { seesPrivate: { some: { programmeId } } } }] }, select: { id: true } });
  return rows.map((u) => u.id);
}

export const maySee = async (user: CurrentUser, p: { id: string; kind: string } | null | undefined): Promise<boolean> => p?.kind !== PRIVATE || !hides(await eyesOf(user.id), p);

const refuseIfHidden = async (user: CurrentUser, p: { id: string; kind: string } | null | undefined) => {
  if (!(await maySee(user, p))) throw new AuthorizationError();
};

/** Actions: refuses when the programme is private and not for this login. An id that is not there passes: the action says so itself. */
export async function mustSee(user: CurrentUser, programmeId: string): Promise<void> {
  if (isUuid(programmeId)) await refuseIfHidden(user, await prisma.programme.findUnique({ where: { id: programmeId }, select: { id: true, kind: true } }));
}

const ONE = { select: { id: true, kind: true, title: true } } as const;
/** The programme a flight, train or car belongs to, also once it was called off. */
export const programmeOfLeg = async (legId: string) => {
  const l = await prisma.tripLeg.findUnique({ where: { id: legId }, select: { trip: { select: { programme: ONE } }, cancelledFor: ONE } });
  return l?.trip?.programme ?? l?.cancelledFor ?? null;
};
export async function mustSeeLeg(user: CurrentUser, legId: string): Promise<void> {
  if (isUuid(legId)) await refuseIfHidden(user, await programmeOfLeg(legId));
}

/** An alert of a private programme is for those who see it, and for whoever it was sent to (they drive or go along). */
export async function alertFor(user: CurrentUser, a: { id: string; programmeId: string | null; facts: unknown }): Promise<boolean> {
  const facts = a.facts && typeof a.facts === "object" ? (a.facts as Facts) : {};
  const id = programmeOf(facts, a.programmeId);
  if (!(await isPrivate(facts, id))) return true;
  if (await seesIt(prisma, id, { userId: user.id, personId: null })) return true;
  return (await prisma.alertDelivery.count({ where: { alertId: a.id, userId: user.id } })) > 0;
}
export async function mustSeeAlert(user: CurrentUser, id: string): Promise<void> {
  const a = await prisma.alert.findUnique({ where: { id }, select: { id: true, programmeId: true, facts: true } });
  if (a && !(await alertFor(user, a))) throw new AuthorizationError();
}

export async function mustSeeTodo(user: CurrentUser, todoId: string): Promise<void> {
  if (isUuid(todoId)) await refuseIfHidden(user, (await prisma.todo.findUnique({ where: { id: todoId }, select: { programme: ONE } }))?.programme);
}

// ---- Who sees it ----

/** Only the MP or MLA chooses; while they have no login, whoever sees it does. */
async function mayChoose(db: Db, eyes: Eyes, programmeId: string): Promise<boolean> {
  if (eyes.whole) return true;
  return eyes.ids.has(programmeId) && (await db.user.count({ where: { alertLabel: "executive", active: true } })) === 0;
}

/** Making it open to everybody tells it to everybody: that is for whoever chooses who sees it. */
export const mayOpen = async (user: CurrentUser, programmeId: string): Promise<boolean> => mayChoose(prisma, await eyesOf(user.id), programmeId);

export interface ViewersView {
  /** May change the list. */
  mine: boolean;
  chosen: { key: string; name: string }[];
  /** Everybody who can be ticked, those chosen already too. */
  choices: { key: string; name: string; note: string | null }[];
}

export async function viewersOf(user: CurrentUser, programmeId: string): Promise<ViewersView> {
  const [eyes, shown, rows] = await Promise.all([
    eyesOf(user.id),
    nameFor(user),
    prisma.programmeViewer.findMany({ where: { programmeId }, orderBy: { addedAt: "asc" }, select: { userId: true, personId: true, user: { select: { name: true, person: { select: { name: true } } } }, person: { select: { name: true } } } }),
  ]);
  const chosen = rows.map((r) => ({ key: viewerKey(r), name: r.person?.name ?? shown(r.userId, r.user?.person?.name ?? r.user?.name ?? "") ?? "" }));
  const mine = await mayChoose(prisma, eyes, programmeId);
  if (!mine) return { mine, chosen, choices: [] };
  const [people, logins] = await Promise.all([
    prisma.person.findMany({ where: { AND: [await notTheMember(prisma), { active: true, deletedAt: null }] }, orderBy: { name: "asc" }, select: { id: true, name: true, designation: true, user: { select: { id: true, active: true } } } }),
    // A login without a person on the list. Never the hidden one.
    prisma.user.findMany({ where: { active: true, deletedAt: null, person: null, role: "office", alertLabel: { not: "executive" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const choices = [
    ...people.map((p) => ({ key: p.user?.active ? `u:${p.user.id}` : `p:${p.id}`, name: p.name, note: p.designation })),
    ...logins.map((u) => ({ key: `u:${u.id}`, name: u.name, note: null })),
  ];
  return { mine, chosen, choices: [...choices, ...chosen.filter((c) => !choices.some((x) => x.key === c.key)).map((c) => ({ ...c, note: null }))] };
}

/** Sets who sees it. `was`: those the page showed; a list somebody else changed meanwhile is refused. */
export async function saveViewers(user: CurrentUser, programmeId: string, keys: string[], was: string): Promise<ActionResult> {
  await mustSee(user, programmeId);
  const picks = [...new Set(keys)].map((k) => ({ key: k, who: readViewer(k) }));
  if (picks.length > 200 || picks.some((p) => !p.who)) return refuse("invalid");
  const { choices } = await viewersOf(user, programmeId);
  const eyes = await eyesOf(user.id);
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ kind: string }[]>`SELECT "kind" FROM "programmes" WHERE "id" = ${programmeId}::uuid FOR UPDATE`;
    if (!row) return refuse("gone");
    if (row.kind !== PRIVATE) return refuse("stale");
    if (!(await mayChoose(tx, eyes, programmeId))) return refuse("notAllowed");
    const old = await tx.programmeViewer.findMany({ where: { programmeId }, select: { id: true, userId: true, personId: true } });
    const same = (a: string[]) => [...a].sort().join();
    if (same(old.map(viewerKey)) === same(picks.map((p) => p.key))) return done("saved");
    if (same(old.map(viewerKey)) !== same(was.split(",").filter(Boolean))) return refuse("stale");
    // Without the MP or MLA's login somebody has to be left who can open it.
    if (!eyes.whole && !picks.length) return refuse("viewerNeeded");
    const fresh = picks.filter((p) => !old.some((o) => viewerKey(o) === p.key));
    if (fresh.some((p) => !choices.some((c) => c.key === p.key))) return refuse("tripChoiceGone");
    await tx.programmeViewer.deleteMany({ where: { id: { in: old.filter((o) => !picks.some((p) => p.key === viewerKey(o))).map((o) => o.id) } } });
    if (fresh.length) await tx.programmeViewer.createMany({ data: fresh.map((p) => ({ programmeId, ...p.who!, addedById: user.id })), skipDuplicates: true });
    await audit(tx, actorOf(user), "app", { action: "programme.viewers", entityType: "programme", entityId: programmeId, summary: "Who sees it changed" });
    return done("saved");
  });
}

/** One that has just become private is seen by whoever made it so; one that is private no more needs no list. */
export async function viewersFollow(tx: Db, user: CurrentUser, programmeId: string, was: string | null, now: string): Promise<void> {
  if (now === PRIVATE && was !== PRIVATE) await tx.programmeViewer.createMany({ data: [{ programmeId, userId: user.id, addedById: user.id }], skipDuplicates: true });
  if (now !== PRIVATE && was === PRIVATE) await tx.programmeViewer.deleteMany({ where: { programmeId } });
}

// ---- The history ----

/** Kept with a deleted private programme: its promises and tickets. */
const coversOf = (before: unknown): string[] => {
  const ids = before && typeof before === "object" ? (before as { covers?: unknown }).covers : null;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
};

/** Ids whose history lines stay covered: private programmes this login does not see, also deleted ones, with their promises and tickets. */
export async function coveredHistory(user: CurrentUser): Promise<ReadonlySet<string>> {
  const eyes = await eyesOf(user.id);
  if (eyes.whole) return new Set();
  const [there, gone] = await Promise.all([
    prisma.programme.findMany({ where: { kind: PRIVATE, id: { notIn: [...eyes.ids] } }, select: { id: true, todos: { select: { id: true } }, cancelledLegs: { select: { id: true } }, trip: { select: { legs: { select: { id: true } } } } } }),
    prisma.auditLog.findMany({ where: { action: "programme.delete", before: { path: ["kind"], equals: PRIVATE } }, select: { entityId: true, before: true } }),
  ]);
  return new Set([...there.flatMap((p) => [p.id, ...p.todos.map((x) => x.id), ...p.cancelledLegs.map((x) => x.id), ...(p.trip?.legs ?? []).map((x) => x.id)]), ...gone.flatMap((g) => [...(g.entityId ? [g.entityId] : []), ...coversOf(g.before)])]);
}
