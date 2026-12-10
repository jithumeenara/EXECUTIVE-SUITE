import "server-only";
import { prisma } from "@/lib/db";
import { executiveFilter, type CurrentUser } from "@/lib/authz";
import { formatDay, formatTime } from "@/lib/time";

/** People who can be assigned tasks (active logins). */
export async function peopleOptions() {
  const users = await prisma.user.findMany({ where: { OR: [{ banned: false }, { banned: null }] }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } });
  return users.map((u) => ({ value: u.id, label: u.name }));
}

/** Recent and upcoming programmes for "related programme" pickers (only executives this user may see). */
export async function programmeOptions(user: CurrentUser, executiveId?: string) {
  const from = new Date(Date.now() - 30 * 86_400_000);
  const rows = await prisma.programme.findMany({
    where: { AND: [await executiveFilter(user), executiveId ? { executiveId } : {}], officialStart: { gte: from } },
    orderBy: { officialStart: "asc" },
    take: 200,
    select: { id: true, title: true, officialStart: true },
  });
  return rows.map((p) => ({ value: p.id, label: `${formatDay(p.officialStart)} ${formatTime(p.officialStart)} · ${p.title}` }));
}

export async function venueOptions() {
  const rows = await prisma.venue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, district: true } });
  return rows.map((v) => ({ value: v.id, label: v.district ? `${v.name} (${v.district})` : v.name }));
}
