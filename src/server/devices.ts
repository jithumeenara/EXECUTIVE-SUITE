import "server-only";
import { auth } from "@/lib/auth";
import { sessionHeaders } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { istDateKey } from "@/lib/time";
import { browserLabel } from "@/lib/web-push";

export interface Device {
  id: string;
  label: string;
  /** IST days: signed in, and last used (kept to the day). */
  since: string;
  last: string;
}

/** Where a login is signed in now, the newest first. Two browsers on one phone are two. */
export async function devicesOf(userId: string): Promise<Device[]> {
  const rows = await prisma.session.findMany({ where: { userId, expiresAt: { gt: new Date() } }, select: { id: true, userAgent: true, createdAt: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 50 });
  return rows.map((s) => ({ id: s.id, label: browserLabel(s.userAgent ?? ""), since: istDateKey(s.createdAt), last: istDateKey(s.updatedAt) }));
}

/** One's own login on devices other than this one. */
export async function otherDevices(userId: string): Promise<{ id: string; label: string; last: string }[]> {
  const here = (await auth.api.getSession({ headers: await sessionHeaders() }))?.session.id;
  return here ? (await devicesOf(userId)).filter((d) => d.id !== here).map(({ id, label, last }) => ({ id, label, last })) : [];
}

/** On how many devices each login is signed in. For the Global Admin's list. */
export async function deviceCounts(): Promise<Map<string, number>> {
  const rows = await prisma.session.groupBy({ by: ["userId"], where: { expiresAt: { gt: new Date() } }, _count: true });
  return new Map(rows.map((r) => [r.userId, r._count]));
}
