import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { FIELD, sealField } from "@/lib/field-crypto";
import { isUuid } from "@/lib/ids";
import { isToken, isValidFor, linkState, MAP_TRIES, OPEN_LINKS, plainText, TRIES, type LinkState } from "@/lib/organiser-link";
import { parseMapsLink } from "@/lib/maps-link";
import { checkProgramme } from "@/lib/programme-rules";
import { appAudit, audit } from "@/server/audit";
import { isSitting, PRIVATE, toChoose } from "@/lib/kinds";
import { kindRows } from "@/server/kinds";
import { hides, type Eyes } from "@/lib/private";
import { placeRow, readNamedPlace } from "@/server/places";

// The one-time link for an organiser (DECISIONS 20). The token is the only key: 24 random bytes, kept
// as SHA-256. What arrives is an invitation to decide, never a programme on the calendar, and the
// organiser is told nothing about the office's own programmes.

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const DAY = 86_400_000;

/** Makes a link. `id` comes from the page, so the same tap twice makes one. */
export async function makeLink(input: { id: string; minutes: number; kind: string; forWhom: string }, user: CurrentUser): Promise<{ ok: true; token: string; expiresAt: Date } | { ok: false; result: ActionResult }> {
  if (!isUuid(input.id) || !isValidFor(input.minutes)) return { ok: false, result: refuse("invalid") };
  const kind = input.kind;
  if (kind === PRIVATE || isSitting(kind) || !toChoose(await kindRows()).includes(kind)) return { ok: false, result: refuse("kindFirst", ["kind"]) };
  const token = randomBytes(24).toString("base64url");
  const forWhom = plainText(input.forWhom).trim().replace(/\s+/g, " ").slice(0, 120) || null;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"organiser-links:" + user.id}))`;
    if (await tx.organiserLink.findUnique({ where: { id: input.id }, select: { id: true } })) return { ok: false as const, result: refuse("linkTwice") };
    const now = new Date();
    const open = await tx.organiserLink.count({ where: { createdById: user.id, usedAt: null, endedAt: null, expiresAt: { gt: now } } });
    if (open >= OPEN_LINKS) return { ok: false as const, result: refuse("linkMany") };
    const expiresAt = new Date(now.getTime() + input.minutes * 60_000);
    await tx.organiserLink.create({ data: { id: input.id, tokenHash: hashOf(token), kind, forWhom, createdAt: now, expiresAt, createdById: user.id } });
    await audit(tx, actorOf(user), "app", {
      action: "organiserLink.create",
      entityType: "organiserLink",
      entityId: input.id,
      summary: `Link for an organiser made (${kind}), works for ${input.minutes} minutes`,
    });
    return { ok: true as const, token, expiresAt };
  });
}

export async function endLink(id: string, user: CurrentUser): Promise<ActionResult> {
  if (!isUuid(id)) return refuse("gone");
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.organiserLink.updateMany({ where: { id, usedAt: null, endedAt: null }, data: { endedAt: new Date() } });
    if (count) await audit(tx, actorOf(user), "app", { action: "organiserLink.end", entityType: "organiserLink", entityId: id, summary: "Link for an organiser ended" });
    return done();
  });
}

export interface LinkRow {
  id: string;
  kind: string;
  forWhom: string | null;
  byId: string | null;
  by: string | null;
  state: LinkState;
  expiresAt: Date;
  usedAt: Date | null;
  /** null too when it was made private since, for somebody who may not see it. */
  programme: { id: string; title: string } | null;
}

/** The links of the last seven days, newest first. */
export async function recentLinks(now: Date, eyes: Eyes): Promise<LinkRow[]> {
  const rows = await prisma.organiserLink.findMany({
    where: { createdAt: { gt: new Date(now.getTime() - 7 * DAY) } },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, kind: true, forWhom: true, expiresAt: true, usedAt: true, endedAt: true, createdById: true, createdBy: { select: { name: true } }, programme: { select: { id: true, title: true, kind: true } } },
  });
  return rows.map((r) => ({ id: r.id, kind: r.kind, forWhom: r.forWhom, byId: r.createdById, by: r.createdBy?.name ?? null, state: linkState(r, now), expiresAt: r.expiresAt, usedAt: r.usedAt, programme: r.programme && !hides(eyes, r.programme) ? { id: r.programme.id, title: r.programme.title } : null }));
}

/** What the organiser's page needs. An unknown token reads as "over": nobody learns which ones exist. */
export async function linkByToken(token: string, now: Date): Promise<{ state: LinkState; expiresAt: Date | null; kind: string }> {
  const l = isToken(token) ? await prisma.organiserLink.findUnique({ where: { tokenHash: hashOf(token) }, select: { usedAt: true, endedAt: true, expiresAt: true, kind: true } }) : null;
  return l ? { state: linkState(l, now), expiresAt: l.expiresAt, kind: l.kind } : { state: "over", expiresAt: null, kind: "function" };
}

/** The organiser sends the programme: it becomes one invitation to decide, and the link is used up. */
export async function sendByLink(token: string, input: Record<string, unknown>): Promise<ActionResult> {
  if (!isToken(token)) return refuse("linkOver");
  const tokenHash = hashOf(token);
  const now = new Date();
  // Each try counts before anything else is done.
  const { count } = await prisma.organiserLink.updateMany({ where: { tokenHash, usedAt: null, endedAt: null, expiresAt: { gt: now }, tries: { lt: TRIES } }, data: { tries: { increment: 1 } } });
  const link = await linkByToken(token, now);
  if (!count) return refuse(link.state === "used" ? "linkUsed" : "linkOver");

  // The kind is the one the office chose, whatever the form says.
  const clean: Record<string, string> = Object.fromEntries(["title", "date", "start", "reach", "place", "contactName", "contactPhone", "description"].map((k) => [k, plainText(input[k])]));
  clean.kind = link.kind;
  const c = checkProgramme(clean, [link.kind]);
  if (!c.ok) return refuse(c.say, c.fields);
  const v = c.value;
  if (v.startsAt.getTime() <= now.getTime()) return refuse("dayOver", ["date", "start"]);
  if (v.startsAt.getTime() > now.getTime() + 730 * DAY) return refuse("dayTooFar", ["date"]);
  if (!v.place) return refuse("placeMissing", ["place"]);
  if (!v.contactName) return refuse("nameMissing", ["contactName"]);
  if (!v.contactPhone) return refuse("phoneInvalid", ["contactPhone"]);
  const invitedBy = plainText(input.invitedBy).trim().replace(/\s+/g, " ").slice(0, 200) || v.contactName;
  // Reading a map link may cost a look-up of the office's free amount: only in the first tries of a link.
  const placeLink = plainText(input.placeLink).trim().slice(0, 2001);
  const look = (parseMapsLink(v.place) === null && parseMapsLink(placeLink) === null) || (await prisma.organiserLink.count({ where: { tokenHash, tries: { lte: MAP_TRIES } } })) > 0;
  if (!look && !placeLink) return refuse("placeUnsure", ["place"]);
  const place = await readNamedPlace(v.place, placeLink, `organiser:${tokenHash.slice(0, 16)}`, { look, outside: true });
  if (!place.ok) return refuse(place.say, [place.say === "linkInvalid" ? "placeLink" : "place"]);

  return prisma.$transaction(async (tx) => {
    const [l] = await tx.$queryRaw<{ id: string; usedAt: Date | null; endedAt: Date | null; expiresAt: Date; byName: string | null }[]>`
      SELECT l."id", l."usedAt", l."endedAt", l."expiresAt", u."name" AS "byName" FROM "organiser_links" l LEFT JOIN "user" u ON u."id" = l."createdById" WHERE l."tokenHash" = ${tokenHash} FOR UPDATE OF l`;
    const state = l ? linkState(l, new Date()) : "over";
    if (state !== "open") return refuse(state === "used" ? "linkUsed" : "linkOver");
    const placeId = await placeRow(tx, place.found, null);
    const row = await tx.programme.create({
      data: {
        kind: v.kind,
        title: v.title,
        description: v.description,
        placeId,
        startsAt: v.startsAt,
        reachAt: v.reachAt,
        endsAt: v.endsAt,
        contactName: v.contactName,
        contactPhoneSealed: sealField(v.contactPhone, FIELD.programmeContactPhone),
        invitation: "open",
        invitedBy,
      },
      select: { id: true },
    });
    await tx.organiserLink.update({ where: { id: l.id }, data: { usedAt: new Date(), programmeId: row.id } });
    await appAudit(tx, {
      action: "invitation.create",
      entityType: "programme",
      entityId: row.id,
      summary: `Invitation sent in by an organiser${l.byName ? ` through the link of ${l.byName}` : ""}: ${v.title}, ${v.date} ${v.start}${v.reach ? ` (be there ${v.reach})` : ""}`,
      after: { kind: v.kind, title: v.title, date: v.date, start: v.start, reach: v.reach, place: place.found?.name ?? null, contactName: v.contactName, invitedBy },
    });
    return done("linkSent");
  });
}
