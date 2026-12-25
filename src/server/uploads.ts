import "server-only";
import { createHash } from "node:crypto";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { prepareUpload, readStoredFile, removeStoredFile, storeFile, UploadRejected, type PreparedFile } from "@/server/files";

// The member's photo (REBUILD.md 14) and the documents of a work (6.5), through the same checks as
// programme files: the type from the bytes, photos re-encoded without metadata, random names, served
// only after sign-in. A file is written to disk first; if the save then fails it is removed again.

export async function prepared(file: unknown): Promise<{ ok: true; file: PreparedFile } | { ok: false; r: ActionResult }> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, r: refuse("fileUnreadable", ["file"]) };
  try {
    return { ok: true, file: await prepareUpload(file) };
  } catch (err) {
    if (err instanceof UploadRejected) return { ok: false, r: refuse(err.say, ["file"]) };
    throw err;
  }
}

/** A photo put on disk before the save it belongs to; the caller removes it when that save fails. */
export async function storePhoto(file: unknown): Promise<{ ok: true; photo: { photoKey: string; photoType: string } } | { ok: false; r: ActionResult }> {
  const p = await prepared(file);
  if (!p.ok) return p;
  if (p.file.contentType === "application/pdf") return { ok: false, r: refuse("photoOnly", ["file"]) };
  return { ok: true, photo: { photoKey: await storeFile(p.file), photoType: p.file.contentType } };
}

/** A new photo of the member: images only. The old file is removed once the new one is saved. */
export async function setMemberPhoto(by: CurrentUser, file: unknown): Promise<ActionResult> {
  const p = await prepared(file);
  if (!p.ok) return p.r;
  if (p.file.contentType === "application/pdf") return refuse("photoOnly", ["file"]);
  const key = await storeFile(p.file);
  let old: string | null = null;
  let same = false;
  try {
    const r = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('member'))`;
      const [m] = await tx.$queryRaw<{ photoKey: string | null }[]>`SELECT "photoKey" FROM "member" WHERE "id" = 1 FOR UPDATE`;
      if (!m) return refuse("memberFirst");
      old = m.photoKey;
      // The same photo sent again (a second tap) changes nothing and is written to the history once.
      const before = m.photoKey ? await readStoredFile(m.photoKey) : null;
      if (before && createHash("sha256").update(before).digest("hex") === p.file.sha256) {
        same = true;
        return done("photoSaved");
      }
      await tx.member.update({ where: { id: 1 }, data: { photoKey: key, photoType: p.file.contentType, photoAt: new Date(), updatedById: by.id } });
      await audit(tx, actorOf(by), "app", { action: "member.photo", entityType: "member", entityId: "1", summary: "Member's photo changed" });
      return done("photoSaved");
    });
    if (!r.ok || same) {
      await removeStoredFile(key);
      return r;
    }
    if (old && old !== key) await removeStoredFile(old);
    return r;
  } catch (err) {
    await removeStoredFile(key);
    throw err;
  }
}

/** A new photo on one's own profile: images only, and only ever the login's own row. */
export async function setOwnPhoto(by: CurrentUser, file: unknown): Promise<ActionResult> {
  const p = await prepared(file);
  if (!p.ok) return p.r;
  if (p.file.contentType === "application/pdf") return refuse("photoOnly", ["file"]);
  const key = await storeFile(p.file);
  let drop: string | null = key;
  try {
    const r = await prisma.$transaction(async (tx) => {
      const [u] = await tx.$queryRaw<{ photoKey: string | null }[]>`SELECT "photoKey" FROM "user" WHERE "id" = ${by.id} AND "deletedAt" IS NULL FOR UPDATE`;
      if (!u) return { r: refuse("gone"), drop: key };
      // The same photo sent again (a second tap) changes nothing.
      const before = u.photoKey ? await readStoredFile(u.photoKey) : null;
      if (before && createHash("sha256").update(before).digest("hex") === p.file.sha256) return { r: done("photoSaved"), drop: key };
      await tx.user.update({ where: { id: by.id }, data: { photoKey: key, photoType: p.file.contentType, photoAt: new Date() } });
      await audit(tx, actorOf(by), "app", { action: "login.photo", entityType: "user", entityId: by.id, summary: `${by.name}: own photo changed` });
      return { r: done("photoSaved"), drop: u.photoKey };
    });
    drop = r.drop;
    return r.r;
  } finally {
    if (drop) await removeStoredFile(drop);
  }
}

/** A document of a work (an order, an estimate, a site photo). */
export async function addWorkFile(by: CurrentUser, workId: string, file: unknown): Promise<ActionResult> {
  const p = await prepared(file);
  if (!p.ok) return p.r;
  const key = await storeFile(p.file);
  try {
    const r = await prisma.$transaction(async (tx) => {
      const [w] = await tx.$queryRaw<{ name: string; removedAt: Date | null }[]>`SELECT "name", "removedAt" FROM "works" WHERE "id" = ${workId}::uuid FOR UPDATE`;
      if (!w || w.removedAt) return refuse("gone");
      // The same file sent twice (a second tap) is kept once.
      const twin = await tx.workFile.findFirst({ where: { workId, sha256: p.file.sha256 }, select: { id: true } });
      if (twin) return done("fileAdded");
      const f = await tx.workFile.create({
        data: { workId, fileName: p.file.fileName, contentType: p.file.contentType, sizeBytes: p.file.bytes.length, sha256: p.file.sha256, storageKey: key, uploadedById: by.id },
        select: { id: true },
      });
      await audit(tx, actorOf(by), "app", { action: "work.file", entityType: "work", entityId: workId, summary: `Document added to ${w.name}: ${p.file.fileName}`.slice(0, 500), after: { file: f.id } });
      return { ok: true as const, say: "fileAdded" as const, kept: true };
    });
    if (!("kept" in r)) await removeStoredFile(key);
    return r.ok ? done(r.say) : r;
  } catch (err) {
    await removeStoredFile(key);
    throw err;
  }
}
