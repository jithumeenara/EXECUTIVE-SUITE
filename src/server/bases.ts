import "server-only";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { pointKey } from "@/lib/road-route";
import { MAX_BASES, type BaseKind } from "@/lib/stay-rules";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { audit } from "@/server/audit";
import type { Found } from "@/server/places";

// The member's homes and offices (DECISIONS 47). The history says that one was added, changed or
// taken off, never its address.

/** Takes back what was written so far and gives the refusal. */
class Refused extends Error {
  constructor(readonly answer: ActionResult) {
    super("refused");
  }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
const lock = async (tx: Tx) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('member'))`;
  // A stay for a night takes this one before it notes a home or office.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('night-stays'))`;
};
const word = (kind: string) => (kind === "home" ? "Home" : "Office");

/** A row of its own, never one of a programme: moving that one on the map must not move the home. */
const ownPlace = async (tx: Tx, f: Found, userId: string) =>
  (await tx.place.create({ data: { name: f.name, latitude: f.latitude, longitude: f.longitude, googlePlaceId: f.googlePlaceId, address: f.address, updatedById: userId }, select: { id: true } })).id;

/** An address that is not used any more does not stay behind, nor its point in the roads kept from Google. */
export async function dropPlace(tx: Tx, id: string) {
  const p = await tx.place.findUnique({ where: { id }, select: { latitude: true, longitude: true } });
  const { count } = await tx.place.deleteMany({ where: { id, base: { is: null }, programmes: { none: {} }, tripsFrom: { none: {} }, nights: { none: {} } } });
  if (!count || !p || p.latitude === null || p.longitude === null) return;
  const key = pointKey({ latitude: p.latitude, longitude: p.longitude });
  await tx.roadRoute.deleteMany({ where: { OR: [{ a: key }, { b: key }] } });
}

export interface BaseInput {
  id: string | null;
  version: string;
  kind: BaseKind;
  label: string;
  /** Null: the place was not changed. */
  found: Found | null;
  /** A day usually starts here. */
  usual: boolean;
  /** Who is in charge there; null = nobody, undefined = not asked. Counts from the Global Admin only. */
  inChargeId?: string | null;
}

/** Puts somebody (or nobody) in charge; the caller holds the row of the home or office. A refusal, or null. */
export async function putInCharge(tx: Tx, user: CurrentUser, baseId: string, personId: string | null): Promise<ActionResult | null> {
  const b = await tx.memberBase.findUniqueOrThrow({ where: { id: baseId }, select: { kind: true, label: true, inChargeId: true, inCharge: { select: { name: true } } } });
  if (b.inChargeId === personId) return null;
  if (personId) await tx.$queryRaw`SELECT 1 FROM "people" WHERE "id" = ${personId}::uuid FOR SHARE`;
  const p = personId ? await tx.person.findFirst({ where: { id: personId, active: true, deletedAt: null }, select: { name: true } }) : null;
  if (personId && !p) return refuse("tripChoiceGone", ["inCharge"]);
  await tx.memberBase.update({ where: { id: baseId }, data: { inChargeId: personId, updatedById: user.id } });
  await audit(tx, actorOf(user), "app", { action: "member.inCharge", entityType: "member", entityId: "1", summary: `In charge of ${b.label || word(b.kind)}: ${b.inCharge?.name ?? "nobody"} → ${p?.name ?? "nobody"}`, before: { person: b.inCharge?.name ?? null }, after: { person: p?.name ?? null } });
  return null;
}

export async function saveBase(user: CurrentUser, v: BaseInput): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lock(tx);
    const member = await tx.member.findUnique({ where: { id: 1 }, select: { startBaseId: true } });
    if (!member) return refuse("memberFirst");
    const rows = await tx.memberBase.findMany({ where: { endedAt: null }, select: { id: true, kind: true, label: true, placeId: true, updatedAt: true } });
    const cur = v.id ? rows.find((r) => r.id === v.id) : null;
    if (v.id && !cur) return refuse("gone");
    if (cur && cur.updatedAt.toISOString() !== v.version) return refuse("stale");
    if (!cur && !v.found) return refuse("placeMissing", ["place"]);
    if (!cur && rows.length >= MAX_BASES) return refuse("basesFull");
    const kind = cur ? cur.kind : v.kind;
    if (rows.some((r) => r.id !== cur?.id && r.kind === kind && r.label.toLowerCase() === v.label.toLowerCase())) return refuse(v.label ? "baseNameTaken" : "baseNameMissing", ["label"]);

    const placeId = v.found ? await ownPlace(tx, v.found, user.id) : cur!.placeId;
    let id = cur?.id;
    if (!cur) id = (await tx.memberBase.create({ data: { kind, label: v.label, placeId, updatedById: user.id }, select: { id: true } })).id;
    else if (v.found || cur.label !== v.label) await tx.memberBase.update({ where: { id: cur.id }, data: { label: v.label, placeId, updatedById: user.id } });
    if (cur && placeId !== cur.placeId) {
      // A trip that starts there goes on doing so: the old address would show on it.
      await tx.trip.updateMany({ where: { fromPlaceId: cur.placeId }, data: { fromPlaceId: placeId } });
      await dropPlace(tx, cur.placeId);
    }
    // The first one is where a day starts, until another is chosen.
    const starts = member.startBaseId !== id && (v.usual || !rows.some((r) => r.id === member.startBaseId));
    if (starts) await tx.member.update({ where: { id: 1 }, data: { startBaseId: id, dayStart: kind, updatedById: user.id } });
    const what = [cur && v.found ? "place" : null, cur && cur.label !== v.label ? "name" : null, starts ? "usual start" : null].filter(Boolean);
    const no = v.inChargeId === undefined || !may(user.role, "accounts") ? null : await putInCharge(tx, user, id!, v.inChargeId);
    if (no) throw new Refused(no);
    if (!cur || what.length) await audit(tx, actorOf(user), "app", { action: "member.bases", entityType: "member", entityId: "1", summary: cur ? `${word(kind)} changed: ${what.join(", ")}` : `${word(kind)} added` });
    return done("saved");
  }).catch((err: unknown) => {
    if (err instanceof Refused) return err.answer;
    throw err;
  });
}

export async function endBase(user: CurrentUser, id: string, version: string): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lock(tx);
    // A trip that chooses it at this moment holds the row (saveTrip).
    await tx.$queryRaw`SELECT 1 FROM "member_bases" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const cur = await tx.memberBase.findUnique({ where: { id } });
    // Taken off already, by a second tap or somebody else.
    if (!cur || cur.endedAt) return done();
    if (cur.updatedAt.toISOString() !== version) return refuse("stale");
    const today = new Date(`${todayKey()}T00:00:00Z`);
    if (await tx.nightStay.count({ where: { baseId: id, night: { gte: today } } })) return refuse("baseInUse");
    if (await tx.trip.count({ where: { fromPlaceId: cur.placeId, programme: { endsAt: { gte: new Date() }, status: { notIn: ["cancelled", "postponed"] } } } })) return refuse("baseInUse");
    const used = (await tx.nightStay.count({ where: { baseId: id } })) + (await tx.trip.count({ where: { fromPlaceId: cur.placeId } }));
    const member = await tx.member.findUnique({ where: { id: 1 }, select: { startBaseId: true } });
    if (member?.startBaseId === id) {
      // Every day without a stay of its own starts here: a person says where they start instead.
      if (await tx.memberBase.count({ where: { endedAt: null, id: { not: id } } })) return refuse("baseIsUsual");
      await tx.member.update({ where: { id: 1 }, data: { startBaseId: null, updatedById: user.id } });
    }
    // Nobody works there any more.
    await tx.person.updateMany({ where: { baseId: id }, data: { baseId: null, version: { increment: 1 } } });
    if (used) await tx.memberBase.update({ where: { id }, data: { endedAt: new Date(), inChargeId: null, updatedById: user.id } });
    else {
      await tx.memberBase.delete({ where: { id } });
      await dropPlace(tx, cur.placeId);
    }
    await audit(tx, actorOf(user), "app", { action: "member.bases", entityType: "member", entityId: "1", summary: `${word(cur.kind)} removed` });
    return done();
  });
}
