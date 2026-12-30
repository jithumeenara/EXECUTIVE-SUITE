import "server-only";
import type { Prisma } from "@/generated/prisma/client";

// The member themself may stand in the list of people too (owner, 27 Dec 2026): that row never goes along,
// is never in charge and is never offered. It is the one ticked as the member; while nobody has said, the
// one with the member's own name; and the person of the member's login.

type Db = Pick<Prisma.TransactionClient, "member" | "person">;

const nameOf = async (db: Db) => (await db.member.findUnique({ where: { id: 1 }, select: { name: true } }))?.name.trim() ?? "";
// Written without NOT around a nullable column: that would leave out everybody nobody has said anything about.
const others = (name: string): Prisma.PersonWhereInput => ({
  AND: [
    { OR: [{ isMember: false }, { isMember: null, ...(name ? { NOT: { name: { equals: name, mode: "insensitive" } } } : {}) }] },
    { OR: [{ userId: null }, { user: { is: { alertLabel: { not: "executive" } } } }] },
  ],
});

/** For a list of people to choose from or to show. */
export const notTheMember = async (db: Db): Promise<Prisma.PersonWhereInput> => others(await nameOf(db));

/** Of these, the ones that are the member. */
export async function membersAmong(db: Db, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rest = new Set((await db.person.findMany({ where: { AND: [{ id: { in: [...ids] } }, others(await nameOf(db))] }, select: { id: true } })).map((p) => p.id));
  return new Set(ids.filter((id) => !rest.has(id)));
}
