import "server-only";
import { notTheMember } from "@/server/member-people";
import { createHash, randomBytes } from "node:crypto";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { isUuid } from "@/lib/ids";
import { byRailOrAir } from "@/lib/journey-rules";
import { isToken, plainText } from "@/lib/organiser-link";
import { parseRideAnswer, readRideAnswer, RIDE_TRIES, rideLinkState, showsPhone, type RideAnswer, type RideLinkState, type RidePurpose } from "@/lib/ride-link";
import { appAudit, audit } from "@/server/audit";
import { prepared } from "@/server/uploads";
import { oneTryAtATime } from "@/server/sign-in-guard";
import { removeStoredFile, storeFile } from "@/server/files";
import { endLinks, legEntity, legName, lockedLeg } from "@/server/journeys";

// The links about the vehicle at the other end (update 7): one that who arranges it fills in, one for the
// driver there. The token is the only key: 24 random bytes, kept as SHA-256. Neither tells anything of
// the office but this one arrival, and what is sent in counts only once the office says so.

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const LEG = {
  id: true,
  mode: true,
  carrier: true,
  toText: true,
  fromText: true,
  arrivesAt: true,
  plannedArrivesAt: true,
  landedAt: true,
  cancelledAt: true,
  rideWait: true,
  toPlace: { select: { latitude: true, longitude: true } },
  trip: { select: { programme: { select: { kind: true } } } },
} as const;
const isPrivate = (l: { trip: { programme: { kind: string } } | null }) => l.trip?.programme.kind === "private";

/** Makes a link; the one of the same kind before it ends. `id` comes from the page, so the same tap twice makes one. */
export async function makeRideLink(input: { id: string; legId: string; purpose: RidePurpose; contactId: string }, user: CurrentUser): Promise<{ ok: true; token: string } | { ok: false; result: ActionResult }> {
  const no = (say: Parameters<typeof refuse>[0], fields?: string[]) => ({ ok: false as const, result: refuse(say, fields) });
  if (!isUuid(input.id) || !isUuid(input.legId) || (input.contactId && !isUuid(input.contactId))) return no("invalid");
  const token = randomBytes(24).toString("base64url");
  return prisma.$transaction(async (tx) => {
    const l = await lockedLeg(tx, input.legId);
    if (!l) return no("gone");
    const now = new Date();
    if (await tx.rideLink.findUnique({ where: { id: input.id }, select: { id: true } })) return no("linkTwice");
    const p = l.trip ? await tx.programme.findUnique({ where: { id: l.trip.programmeId }, select: { kind: true } }) : null;
    if (!byRailOrAir(l.mode) || p?.kind === "private" || rideLinkState({ purpose: input.purpose, endedAt: null, usedAt: null }, l, now) !== "open") return no("legGone");
    if (input.purpose === "driver") {
      if (!l.pickupPersonId && !l.pickupName) return no("rideNoDriver");
      const who = input.contactId ? await tx.person.findUnique({ where: { id: input.contactId }, select: { active: true, phoneSealed: true } }) : null;
      if (!who?.active || !who.phoneSealed) return no("rideWhom", ["contactId"]);
    }
    await tx.rideLink.updateMany({ where: { legId: l.id, purpose: input.purpose, endedAt: null, usedAt: null }, data: { endedAt: now } });
    await tx.rideLink.create({ data: { id: input.id, legId: l.id, purpose: input.purpose, tokenHash: hashOf(token), contactId: input.purpose === "driver" ? input.contactId : null, createdAt: now, createdById: user.id } });
    await audit(tx, actorOf(user), "app", { action: "rideLink.create", ...legEntity(l), summary: `${legName(l)}: link made for ${input.purpose === "driver" ? "the driver there" : "who arranges the vehicle there"}`, after: { purpose: input.purpose } });
    return { ok: true as const, token };
  });
}

/** The flight or train a link is for; "" when there is no such link. */
export const legOfLink = async (id: string): Promise<string> => (isUuid(id) ? ((await prisma.rideLink.findUnique({ where: { id }, select: { legId: true } }))?.legId ?? "") : "");

export async function endRideLink(id: string, user: CurrentUser): Promise<ActionResult> {
  if (!isUuid(id)) return refuse("gone");
  return prisma.$transaction(async (tx) => {
    const row = await tx.rideLink.findUnique({ where: { id }, select: { legId: true, purpose: true } });
    const l = row && (await lockedLeg(tx, row.legId));
    if (!l) return refuse("gone");
    const { count } = await tx.rideLink.updateMany({ where: { id, usedAt: null, endedAt: null }, data: { endedAt: new Date() } });
    if (count) await audit(tx, actorOf(user), "app", { action: "rideLink.end", ...legEntity(l), summary: `${legName(l)}: link ended`, after: { purpose: row.purpose } });
    return done();
  });
}

export interface RideLinks {
  fill: { id: string } | null;
  driver: { id: string } | null;
  /** Sent in and waiting for the office. */
  sent: { id: string; at: Date; answer: RideAnswer; photo: boolean } | null;
}
/** The links of one flight or train, for its page. */
export async function rideLinksOf(leg: { id: string; arrivesAt: Date; cancelledAt: Date | null }, now: Date): Promise<RideLinks> {
  const rows = await prisma.rideLink.findMany({ where: { legId: leg.id, OR: [{ endedAt: null, usedAt: null }, { usedAt: { not: null }, decidedAt: null }] }, orderBy: { createdAt: "desc" }, select: { id: true, purpose: true, endedAt: true, usedAt: true, answerSealed: true, photoKey: true } });
  const open = (purpose: RidePurpose) => {
    const r = rows.find((x) => x.purpose === purpose && rideLinkState(x, leg, now) === "open");
    return r ? { id: r.id } : null;
  };
  const s = rows.find((x) => x.usedAt && x.answerSealed);
  const answer = parseRideAnswer(openField(s?.answerSealed, FIELD.rideAnswer));
  return { fill: open("fill"), driver: open("driver"), sent: s && answer ? { id: s.id, at: s.usedAt!, answer, photo: !!s.photoKey } : null };
}

/** People a driver may call: in the list, with a phone. Names only: the phone is not sent to this form. */
export const callablePeople = async () => prisma.person.findMany({ where: { ...(await notTheMember(prisma)), active: true, deletedAt: null, phoneSealed: { not: null } }, select: { id: true, name: true, role: true }, orderBy: [{ role: "asc" }, { name: "asc" }] });

export interface RidePage {
  state: RideLinkState;
  purpose: RidePurpose;
  arrival: { mode: string; carrier: string | null; to: string; at: Date; was: Date | null; landed: boolean; wait: string | null; point: { latitude: number; longitude: number } | null } | null;
  contact: { name: string; phone: string | null } | null;
}
const OVER: RidePage = { state: "over", purpose: "fill", arrival: null, contact: null };

/** What the open page shows. An unknown token reads as "over": nobody learns which ones exist. */
export async function rideByToken(token: string, now: Date): Promise<RidePage> {
  if (!isToken(token)) return OVER;
  const l = await prisma.rideLink.findUnique({ where: { tokenHash: hashOf(token) }, select: { purpose: true, endedAt: true, usedAt: true, contact: { select: { name: true, phoneSealed: true, active: true } }, leg: { select: LEG } } });
  if (!l || isPrivate(l.leg)) return OVER;
  const state = rideLinkState(l, l.leg, now);
  const purpose = l.purpose as RidePurpose;
  if (state !== "open") return { state, purpose, arrival: null, contact: null };
  const { latitude, longitude } = l.leg.toPlace ?? { latitude: null, longitude: null };
  return {
    state,
    purpose,
    arrival: { mode: l.leg.mode, carrier: l.leg.carrier, to: l.leg.toText, at: l.leg.arrivesAt, was: l.leg.plannedArrivesAt, landed: !!l.leg.landedAt, wait: purpose === "driver" ? l.leg.rideWait : null, point: latitude !== null && longitude !== null ? { latitude, longitude } : null },
    contact: purpose === "driver" && l.contact?.active ? { name: l.contact.name, phone: showsPhone(l.leg.arrivesAt, now) ? openField(l.contact.phoneSealed, FIELD.personPhone) : null } : null,
  };
}

/** Who arranges it sends the driver: kept sealed until the office says yes or no. */
export async function sendRide(token: string, input: Record<string, unknown>): Promise<ActionResult> {
  if (!isToken(token)) return refuse("linkOver");
  const tokenHash = hashOf(token);
  // Each try counts before anything else is done.
  const { count } = await prisma.rideLink.updateMany({ where: { tokenHash, purpose: "fill", usedAt: null, endedAt: null, tries: { lt: RIDE_TRIES } }, data: { tries: { increment: 1 } } });
  const seen = await rideByToken(token, new Date());
  if (!count || seen.state !== "open" || seen.purpose !== "fill") return refuse(seen.state === "used" ? "linkUsed" : "linkOver");
  const r = readRideAnswer(Object.fromEntries(["driver", "phone", "vehicle", "wait"].map((k) => [k, plainText(input[k])])));
  if (!r.ok) return refuse(r.say, [r.field]);
  // A photo of the vehicle, if there is one: looked at only for a link that works, and written anew.
  // One picture at a time for a link: many big ones sent together would fill the memory.
  const given = input.file;
  const file = given instanceof File && given.size ? await oneTryAtATime(tokenHash, () => prepared(given)) : null;
  if (file && !file.ok) return file.r;
  if (file && file.file.contentType === "application/pdf") return refuse("photoOnly", ["file"]);
  const photoKey = file ? await storeFile(file.file) : null;
  let kept = false;
  try {
    const sent = await prisma.$transaction(async (tx) => {
    // The flight's row first, as everywhere.
    const row = await tx.rideLink.findUnique({ where: { tokenHash }, select: { id: true, legId: true } });
    const l = row && (await lockedLeg(tx, row.legId));
    const cur = l && (await tx.rideLink.findUnique({ where: { id: row.id }, select: { purpose: true, endedAt: true, usedAt: true } }));
    const state = l && cur ? rideLinkState(cur, l, new Date()) : "over";
    if (!l || state !== "open") return refuse(state === "used" ? "linkUsed" : "linkOver");
    await tx.rideLink.update({ where: { id: row.id }, data: { usedAt: new Date(), answerSealed: sealField(JSON.stringify(r.value), FIELD.rideAnswer), photoKey, photoType: file?.file.contentType ?? null } });
    await appAudit(tx, { action: "rideLink.sent", ...legEntity(l), summary: `${legName(l)}: driver and vehicle sent in through the link`, after: { driver: "given", vehicle: r.value.vehicle ? "given" : null, photo: photoKey ? "given" : null } });
    return done("linkSent");
    });
    kept = sent.ok;
    return sent;
  } finally {
    if (photoKey && !kept) await removeStoredFile(photoKey);
  }
}

/** The office takes what was sent in, or not. */
export async function decideRide(id: string, version: string, yes: boolean, user: CurrentUser): Promise<ActionResult> {
  if (!isUuid(id)) return refuse("gone");
  let drop: string | null = null;
  const result = await prisma.$transaction(async (tx) => {
    const row = await tx.rideLink.findUnique({ where: { id }, select: { legId: true } });
    const l = row && (await lockedLeg(tx, row.legId));
    if (!l) return refuse("gone");
    const link = await tx.rideLink.findUniqueOrThrow({ where: { id }, select: { usedAt: true, decidedAt: true, answerSealed: true, photoKey: true, photoType: true } });
    if (!link.usedAt || link.decidedAt) return refuse("stale");
    const now = new Date();
    if (!yes) {
      // Not wanted: somebody else's phone is not kept.
      await tx.rideLink.update({ where: { id }, data: { decidedAt: now, answerSealed: null, photoKey: null, photoType: null } });
      drop = link.photoKey;
      await audit(tx, actorOf(user), "app", { action: "rideLink.no", ...legEntity(l), summary: `${legName(l)}: what was sent in is not taken` });
      return done("rideSaved");
    }
    if (String(l.version) !== version) return refuse("stale");
    if (l.cancelledAt) return refuse("legGone");
    const a = parseRideAnswer(openField(link.answerSealed, FIELD.rideAnswer));
    if (!a) return refuse("gone");
    // Another vehicle, or a new photo of it: the photo that was there is over.
    const newCar = !!link.photoKey || (!!a.vehicle && a.vehicle !== l.rideVehicle);
    if (newCar) drop = l.ridePhotoKey;
    await tx.tripLeg.update({
      where: { id: l.id },
      data: { rideBy: l.rideBy ?? "organisers", rideState: "asked", pickupPersonId: null, pickupName: a.driver, pickupPhoneSealed: sealField(a.phone, FIELD.pickupPhone), rideVehicle: a.vehicle || l.rideVehicle, ...(newCar ? { ridePhotoKey: link.photoKey, ridePhotoType: link.photoType } : {}), rideWait: a.wait || l.rideWait, version: { increment: 1 } },
    });
    if (l.trip) await tx.trip.update({ where: { id: l.trip.id }, data: { version: { increment: 1 } } });
    await tx.rideLink.update({ where: { id }, data: { decidedAt: now, answerSealed: null, photoKey: null, photoType: null } });
    await endLinks(tx, l.id, ["fill", "driver"]);
    await audit(tx, actorOf(user), "app", { action: "ticket.ride", ...legEntity(l), summary: `${legName(l)}: vehicle there, as sent in through the link`, before: { driver: l.pickupPersonId || l.pickupName ? "given" : null }, after: { driver: "typed" } });
    return done("rideSaved");
  });
  if (drop) await removeStoredFile(drop);
  return result;
}
