import "server-only";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { cleanVehicleName, dayDate, readValidUntil } from "@/lib/people";
import { isPaperKind, MAX_OTHER_PAPERS, PAPER_LABEL_MAX } from "@/lib/vehicle-papers";
import { audit } from "@/server/audit";
import { removeStoredFile, storeFile } from "@/server/files";
import { prepared } from "@/server/uploads";

// Insurance, pollution, fitness, tax and other papers of a vehicle: until which day, and a photo or
// PDF. Every office login. A renewed paper takes the place of the old one, with its file.

export interface PaperInput {
  vehicleId: string;
  kind: unknown;
  label: unknown;
  until: unknown;
  /** The version the form showed; "" for a new one. */
  version: string;
  file: unknown;
}

const hasFile = (f: unknown): f is File => f instanceof File && f.size > 0;

export async function savePaper(by: CurrentUser, input: PaperInput): Promise<ActionResult> {
  const { kind, vehicleId } = input;
  if (!isPaperKind(kind)) return refuse("invalid");
  const label = kind === "other" ? cleanVehicleName(input.label) : "";
  if (kind === "other" && !label) return refuse("nameMissing", ["label"]);
  if (label.length > PAPER_LABEL_MAX) return refuse("invalid", ["label"]);
  const until = readValidUntil(input.until);
  if (until === "bad") return refuse("validUntilWrong", ["until"]);
  const p = hasFile(input.file) ? await prepared(input.file) : null;
  if (p && !p.ok) return p.r;
  const key = p ? await storeFile(p.file) : null;
  // The new file when nothing was saved, else the one it takes the place of.
  let drop = key;
  try {
    const { r, old } = await prisma.$transaction(async (tx): Promise<{ r: ActionResult; old?: string | null }> => {
      // One change of a vehicle's papers at a time.
      const [v] = await tx.$queryRaw<{ name: string }[]>`SELECT "name" FROM "vehicles" WHERE "id" = ${vehicleId}::uuid FOR UPDATE`;
      if (!v) return { r: refuse("gone") };
      // Compared like the unique index does; "%" and "_" in a name are only letters here.
      const [hit] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "vehicle_papers" WHERE "vehicleId" = ${vehicleId}::uuid AND "kind" = ${kind} AND lower("label") = lower(${label})`;
      const cur = hit ? await tx.vehiclePaper.findUniqueOrThrow({ where: { id: hit.id } }) : null;
      if ((cur ? String(cur.version) : "") !== input.version) return { r: refuse("stale") };
      if (!until && !key && !cur?.storageKey) return { r: refuse("paperEmpty", ["until"]) };
      const was = cur?.validUntil?.toISOString().slice(0, 10) ?? null;
      if (cur && was === until && !key) return { r: done("saved") };
      if (!cur && kind === "other" && (await tx.vehiclePaper.count({ where: { vehicleId, kind } })) >= MAX_OTHER_PAPERS) return { r: refuse("tooManyPapers") };
      const data = {
        validUntil: until ? dayDate(until) : null,
        updatedById: by.id,
        ...(p && key ? { fileName: p.file.fileName, contentType: p.file.contentType, sizeBytes: p.file.bytes.length, storageKey: key } : {}),
      };
      if (cur) await tx.vehiclePaper.update({ where: { id: cur.id }, data: { ...data, version: { increment: 1 } } });
      else await tx.vehiclePaper.create({ data: { vehicleId, kind, label, ...data } });
      await audit(tx, actorOf(by), "app", {
        action: "vehicle.paper",
        entityType: "vehicle",
        entityId: vehicleId,
        summary: `${v.name}: ${label || kind} ${cur ? "changed" : "added"}${key ? ", with a file" : ""}`,
        before: { paper: label || kind, validUntil: was },
        after: { paper: label || kind, validUntil: until },
      });
      return { r: done("saved"), old: key ? (cur?.storageKey ?? null) : null };
    });
    if (old !== undefined) drop = old;
    return r;
  } finally {
    if (drop) await removeStoredFile(drop);
  }
}

export async function removePaper(by: CurrentUser, id: string, version: string): Promise<ActionResult> {
  const { r, file } = await prisma.$transaction(async (tx): Promise<{ r: ActionResult; file?: string | null }> => {
    const [cur] = await tx.$queryRaw<{ vehicleId: string; kind: string; label: string; version: number; storageKey: string | null; name: string }[]>`SELECT p."vehicleId", p."kind", p."label", p."version", p."storageKey", v."name" FROM "vehicle_papers" p JOIN "vehicles" v ON v."id" = p."vehicleId" WHERE p."id" = ${id}::uuid FOR UPDATE OF p`;
    // Taken off already (a second tap): nothing more to do.
    if (!cur) return { r: done("saved") };
    // Renewed since the page was opened: the new paper is not thrown away.
    if (String(cur.version) !== version) return { r: refuse("stale") };
    await tx.vehiclePaper.delete({ where: { id } });
    await audit(tx, actorOf(by), "app", { action: "vehicle.paperOff", entityType: "vehicle", entityId: cur.vehicleId, summary: `${cur.name}: ${cur.label || cur.kind} taken off` });
    return { r: done("saved"), file: cur.storageKey };
  });
  if (file) await removeStoredFile(file);
  return r;
}
