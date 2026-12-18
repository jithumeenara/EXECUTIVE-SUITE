import "server-only";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import { executiveFilter, type CurrentUser } from "@/lib/authz";
import { formatDay, formatTime } from "@/lib/time";
import { placeLine } from "@/lib/place-region";
import { visibleAccounts } from "@/lib/hidden-admin";

/** People who can be assigned tasks (active logins); the Global Administrator only in their own list. */
export async function peopleOptions(viewerRole: string | null) {
  const users = await prisma.user.findMany({ where: { deletedAt: null, AND: [{ OR: [{ banned: false }, { banned: null }] }, visibleAccounts(viewerRole)] }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } });
  return users.map((u) => ({ value: u.id, label: u.name }));
}

/** Recent and upcoming programmes for "related programme" pickers (only executives this user may see). */
export async function programmeOptions(user: CurrentUser, executiveId?: string) {
  const from = new Date(Date.now() - 30 * 86_400_000);
  const rows = await prisma.programme.findMany({
    where: { AND: [await executiveFilter(user), executiveId ? { executiveId } : {}, fullWhere(user)], officialStart: { gte: from } },
    orderBy: { officialStart: "asc" },
    take: 200,
    select: { id: true, title: true, officialStart: true },
  });
  return rows.map((p) => ({ value: p.id, label: `${formatDay(p.officialStart)} ${formatTime(p.officialStart)} · ${p.title}` }));
}

export async function venueOptions() {
  const rows = await prisma.venue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, district: true, state: true, country: true } });
  return rows.map((v) => {
    const where = placeLine(v);
    return { value: v.id, label: where ? `${v.name} (${where})` : v.name };
  });
}

/** Active drivers and vehicles for the leg form. No phone numbers are sent to the browser. */
export async function fleetOptions() {
  const [drivers, vehicles] = await Promise.all([
    prisma.driver.findMany({ where: { active: true, isDriver: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.vehicle.findMany({ where: { active: true }, orderBy: { registration: "asc" }, select: { id: true, registration: true, model: true } }),
  ]);
  return {
    drivers: drivers.map((d) => ({ value: d.id, label: d.name })),
    vehicles: vehicles.map((v) => ({ value: v.id, label: v.model ? `${v.registration} · ${v.model}` : v.registration })),
  };
}
