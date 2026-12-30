import "server-only";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { prisma } from "@/lib/db";
import { getBases } from "@/server/stays";
import type { OfficeChoice } from "./forms";

/** The homes and offices to choose from; who is in charge there only for the Global Admin, who chooses that. */
/** The offices a vehicle may belong to: homes are not among them. */
export async function carOffices(t: Dictionary): Promise<OfficeChoice[]> {
  return ((await getBases())?.list ?? []).filter((b) => b.kind === "office").map((b) => ({ id: b.id, name: b.label || t.stay.kinds.office }));
}

export async function officesFor(t: Dictionary, ga: boolean): Promise<OfficeChoice[]> {
  const list = (await getBases())?.list ?? [];
  const chiefs = new Map(ga ? (await prisma.memberBase.findMany({ where: { endedAt: null }, select: { id: true, inCharge: { select: { id: true, name: true } } } })).map((b) => [b.id, b.inCharge]) : []);
  return list.map((b) => ({ id: b.id, name: b.label || t.stay.kinds[b.kind], ...(ga ? { chief: chiefs.get(b.id) ?? null } : {}) }));
}
