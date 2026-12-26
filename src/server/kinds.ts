import "server-only";
import { randomBytes } from "node:crypto";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { cleanText } from "@/lib/fund-input";
import { ASSEMBLY, KIND_NAME_MAX, kindOfName, PARLIAMENT, PRIVATE } from "@/lib/kinds";
import { oneLine } from "@/lib/people";
import { isPost, showsDelhi } from "@/lib/term";
import { audit } from "@/server/audit";
import { getMember } from "@/server/member";

// The office's own types of programme: added, renamed and taken off by every office login.
// One taken off is only switched off, so older programmes keep it.

const all = (db: Prisma.TransactionClient) => db.programmeKind.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { code: true, name: true, active: true, version: true, position: true } });
/** Only the sittings of the member's own house: the other one is not in a list, and not taken by an action. */
const allowed = <T extends { code: string }>(rows: T[], post: string | null | undefined) => rows.filter((r) => r.code !== (post && isPost(post) && showsDelhi(post) ? ASSEMBLY : PARLIAMENT));
const read = async (tx: Prisma.TransactionClient) => allowed(await all(tx), (await tx.member.findUnique({ where: { id: 1 }, select: { post: true } }))?.post);
/** Every type, asked once for each page. */
export const kindRows = cache(async () => allowed(await all(prisma), (await getMember())?.post));

const MOST = 40;
const lock = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('programme-kinds'))`;

/** Without characters nobody sees, and with a letter or a number, so that no two types look the same. */
const cleanName = (typed: string) => {
  const name = cleanText(oneLine(typed), KIND_NAME_MAX);
  return /[\p{L}\p{N}]/u.test(name) ? name : "";
};

/** The type of that name: one there is, one taken off before (it comes back), or a new one. */
export async function kindByName(by: CurrentUser, typed: string): Promise<{ ok: true; code: string; made: boolean } | { ok: false; result: ActionResult }> {
  const name = cleanName(typed);
  if (!name) return { ok: false, result: refuse("kindName", ["newKind"]) };
  if (name.length > KIND_NAME_MAX) return { ok: false, result: refuse("kindLong", ["newKind"]) };
  return prisma.$transaction(async (tx) => {
    await lock(tx);
    const rows = await read(tx);
    const active = kindOfName(rows.filter((r) => r.active), name, [en, ml]);
    if (active) return { ok: true as const, code: active.code, made: false };
    if (rows.filter((r) => r.active).length >= MOST) return { ok: false as const, result: refuse("kindMany", ["newKind"]) };
    const off = kindOfName(rows, name, [en, ml]);
    const code = off?.code ?? `k_${randomBytes(6).toString("hex")}`;
    if (off) await tx.programmeKind.update({ where: { code }, data: { active: true, version: { increment: 1 } } });
    else await tx.programmeKind.create({ data: { code, name, position: Math.max(0, ...rows.filter((r) => r.code !== PRIVATE).map((r) => r.position)) + 10, createdById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "kind.create", entityType: "programmeKind", entityId: code, summary: `Type of programme added: ${name}`, after: { name } });
    return { ok: true as const, code, made: true };
  });
}

export async function renameKind(by: CurrentUser, code: string, version: string, typed: string): Promise<ActionResult> {
  const name = cleanName(typed);
  if (!name) return refuse("kindName", ["newKind"]);
  if (name.length > KIND_NAME_MAX) return refuse("kindLong", ["newKind"]);
  return prisma.$transaction(async (tx) => {
    await lock(tx);
    const rows = await read(tx);
    const cur = rows.find((r) => r.code === code && r.active);
    if (!cur || code === PRIVATE) return refuse("gone");
    if (String(cur.version) !== version) return refuse("stale");
    // Nothing changed: the app's own word stays in both languages.
    if (kindOfName([cur], name, [en, ml])?.name === null || cur.name === name) return done("saved");
    if (kindOfName(rows.filter((r) => r.active && r.code !== code), name, [en, ml])) return refuse("kindTaken", ["newKind"]);
    await tx.programmeKind.update({ where: { code }, data: { name, version: { increment: 1 } } });
    await audit(tx, actorOf(by), "app", { action: "kind.update", entityType: "programmeKind", entityId: code, summary: `Type of programme renamed: ${name}`, before: { name: cur.name ?? code }, after: { name } });
    return done("saved");
  });
}

export async function removeKind(by: CurrentUser, code: string): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lock(tx);
    const rows = await read(tx);
    const cur = rows.find((r) => r.code === code && r.active);
    if (!cur || code === PRIVATE) return refuse("gone");
    if (rows.filter((r) => r.active && r.code !== PRIVATE).length < 2) return refuse("kindLast");
    await tx.programmeKind.update({ where: { code }, data: { active: false, version: { increment: 1 } } });
    await audit(tx, actorOf(by), "app", { action: "kind.remove", entityType: "programmeKind", entityId: code, summary: `Type of programme taken off: ${cur.name ?? code}`, before: { name: cur.name ?? code } });
    return done();
  });
}
