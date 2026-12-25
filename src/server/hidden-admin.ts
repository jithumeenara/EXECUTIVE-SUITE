import "server-only";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { may, type Role } from "@/lib/roles";

/**
 * Who did something, as this person may read it: the Global Admin's name is "The office" for
 * everybody else, so nobody learns of a login that is not in the people's list.
 */
export async function nameFor(viewer: { role: Role }): Promise<(id: string | null, name: string | null) => string | null> {
  if (may(viewer.role, "accounts")) return (_, name) => name;
  const [hidden, t] = await Promise.all([prisma.user.findMany({ where: { role: "superadmin" }, select: { id: true } }), getDictionary()]);
  const ids = new Set(hidden.map((x) => x.id));
  return (id, name) => (id && ids.has(id) ? t.common.theOffice : name);
}
