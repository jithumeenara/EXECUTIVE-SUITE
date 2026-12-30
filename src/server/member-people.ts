import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { sameText } from "@/lib/people";
import { may } from "@/lib/roles";
import { audit } from "@/server/audit";

// The member themself may stand in the list of people too (owner, 27 Dec 2026): that row never goes along,
// is never in charge and is never offered. It is the one ticked as the member; while nobody has said, the
// one with the member's own name; and the person of the member's login.

type Db = Pick<Prisma.TransactionClient, "member" | "person">;

const nameOf = async (db: Db) => (await db.member.findUnique({ where: { id: 1 }, select: { name: true } }))?.name.trim() ?? "";
// Written without NOT around a nullable column: that would leave out everybody nobody has said anything about.
const others = (name: string): Prisma.PersonWhereInput => ({
  AND: [
    { OR: [{ isMember: false }, { isMember: null, ...(name ? { NOT: { name: sameText(name) } } : {}) }] },
    { OR: [{ userId: null }, { user: { is: { alertLabel: { not: "executive" } } } }] },
  ],
});

/** The rows of the list that are the member, the one with their login first. */
export async function memberRows(db: Db) {
  const rest = others(await nameOf(db));
  const rows = await db.person.findMany({ where: { deletedAt: null, NOT: { id: { in: (await db.person.findMany({ where: { AND: [{ deletedAt: null }, rest] }, select: { id: true } })).map((p) => p.id) } } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, active: true, userId: true, isMember: true, officeLeader: true, user: { select: { id: true, username: true, active: true, alertLabel: true } } } });
  const rank = (p: (typeof rows)[number]) => (p.user?.alertLabel === "executive" ? 0 : p.userId ? 1 : 2) + (p.isMember ? 0 : 3) + (p.active ? 0 : 6);
  return rows.sort((a, b) => rank(a) - rank(b));
}

/**
 * The member has another name now: their login and their row in the list go along, so nobody types it twice.
 * Call it before the member's own row is written. A row that only has the same name may be somebody else:
 * it goes along when the Global Admin changes the name, and never when it is the office leader's.
 */
export async function renameMember(tx: Prisma.TransactionClient, name: string, by: CurrentUser): Promise<void> {
  const sure = (p: { isMember: boolean | null; user: { alertLabel: string } | null }) => p.isMember === true || p.user?.alertLabel === "executive";
  const rows = await memberRows(tx);
  const own = rows.some(sure) ? rows.filter(sure) : may(by.role, "accounts") && rows.length === 1 && !rows[0].officeLeader ? rows : [];
  for (const p of own) {
    await tx.$queryRaw`SELECT 1 FROM "people" WHERE "id" = ${p.id}::uuid FOR UPDATE`;
    const taken = await tx.person.count({ where: { id: { not: p.id }, deletedAt: null, name: sameText(name) } });
    if (p.isMember && (taken || p.name === name)) continue;
    await tx.person.update({ where: { id: p.id }, data: { isMember: true, ...(taken ? {} : { name }), version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "person.update", entityType: "person", entityId: p.id, summary: `Person changed: ${p.name}, goes along with the member's name`, before: { name: p.name, isMember: p.isMember }, after: { name: taken ? p.name : name, isMember: true } });
  }
  for (const u of await tx.user.findMany({ where: { alertLabel: "executive", deletedAt: null, role: "office", name: { not: name } }, select: { id: true, name: true } })) {
    await tx.user.update({ where: { id: u.id }, data: { name } });
    await audit(tx, actorOf(by), "app", { action: "login.rename", entityType: "user", entityId: u.id, summary: `Login's name goes along with the member's: ${name}`, before: { name: u.name }, after: { name } });
  }
}

/** For a list of people to choose from or to show. */
export const notTheMember = async (db: Db): Promise<Prisma.PersonWhereInput> => others(await nameOf(db));

/** Of these, the ones that are the member. */
export async function membersAmong(db: Db, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rest = new Set((await db.person.findMany({ where: { AND: [{ id: { in: [...ids] } }, others(await nameOf(db))] }, select: { id: true } })).map((p) => p.id));
  return new Set(ids.filter((id) => !rest.has(id)));
}
