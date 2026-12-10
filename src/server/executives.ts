import "server-only";
import { prisma } from "@/lib/db";
import { visibleExecutiveIds, type CurrentUser } from "@/lib/authz";

export async function listVisibleExecutives(user: CurrentUser, opts: { includeInactive?: boolean } = {}) {
  const ids = await visibleExecutiveIds(user);
  return prisma.executive.findMany({
    where: { ...(ids === null ? {} : { id: { in: ids } }), ...(opts.includeInactive ? {} : { active: true }) },
    orderBy: { name: "asc" },
  });
}

/**
 * The executive a page is about: ?exec=<id> if visible, otherwise the first visible one.
 * Returns null when there is no executive yet (fresh install) or none linked to this login.
 */
export async function resolveExecutive(user: CurrentUser, requested?: string | string[]) {
  const executives = await listVisibleExecutives(user);
  const wanted = typeof requested === "string" ? requested : undefined;
  const executive = executives.find((e) => e.id === wanted) ?? executives[0] ?? null;
  return { executive, executives };
}
