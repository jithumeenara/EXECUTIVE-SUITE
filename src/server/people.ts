import "server-only";
import { refuse, done, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { FIELD, sealField } from "@/lib/field-crypto";
import { PHONE_RE, cleanPersonName, cleanVehicleNumber, isPersonRole } from "@/lib/people";
import { audit } from "@/server/audit";
import { dropLink } from "@/server/telegram/links";

// People and vehicles that have no login (driver, gunman, PA, photographer, staff, other).
// Never deleted: switched off, so old trips keep their names. A phone is sealed and never goes into
// the history ("phone changed" only).

const isUnique = (err: unknown) => {
  const e = err as { code?: string; meta?: { driverAdapterError?: { cause?: { kind?: string } } }; message?: string };
  return e?.code === "P2002" || e?.meta?.driverAdapterError?.cause?.kind === "UniqueConstraintViolation" || /unique|23505/i.test(e?.message ?? "");
};

export interface PersonInput {
  id?: unknown;
  name: unknown;
  role: unknown;
  phone: unknown;
  phoneWas?: unknown;
  version?: unknown;
}

export async function savePerson(by: CurrentUser, input: PersonInput): Promise<ActionResult> {
  const name = cleanPersonName(input.name);
  if (!name) return refuse("nameMissing", ["name"]);
  if (name.length > 120) return refuse("invalid", ["name"]);
  if (!isPersonRole(input.role)) return refuse("invalid", ["role"]);
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  if (phone && !PHONE_RE.test(phone)) return refuse("badPhone", ["phone"]);
  const role = input.role;
  try {
    return await prisma.$transaction(async (tx) => {
      if (typeof input.id !== "string" || !input.id) {
        const p = await tx.person.create({ data: { name, role, phoneSealed: sealField(phone, FIELD.personPhone), createdById: by.id, updatedById: by.id }, select: { id: true } });
        await audit(tx, actorOf(by), "app", { action: "person.create", entityType: "person", entityId: p.id, summary: `Person added: ${name} (${role})${phone ? ", phone added" : ""}`, after: { name, role } });
        return done("personAdded");
      }
      const [cur] = await tx.$queryRaw<{ name: string; role: string; version: number; phoneSealed: string | null }[]>`SELECT "name", "role", "version", "phoneSealed" FROM "people" WHERE "id" = ${input.id}::uuid FOR UPDATE`;
      if (!cur) return refuse("gone");
      if (String(cur.version) !== String(input.version)) return refuse("stale");
      const phoneChanged = (phone || "") !== (typeof input.phoneWas === "string" ? input.phoneWas : "");
      const changes: Record<string, string> = {};
      const was: Record<string, string> = {};
      if (cur.name !== name) { was.name = cur.name; changes.name = name; }
      if (cur.role !== role) { was.role = cur.role; changes.role = role; }
      if (!phoneChanged && cur.name === name && cur.role === role) return done("saved");
      await tx.person.update({
        where: { id: input.id },
        data: { name, role, ...(phoneChanged ? { phoneSealed: sealField(phone, FIELD.personPhone) } : {}), version: { increment: 1 }, updatedById: by.id },
      });
      // The chat was linked by the old number.
      if (phoneChanged) await dropLink(tx, { personId: input.id }, actorOf(by), "app", "phone changed");
      // A driver who is no longer a driver is no longer anybody's usual driver.
      if (role !== "driver") await tx.vehicle.updateMany({ where: { defaultDriverId: input.id }, data: { defaultDriverId: null, version: { increment: 1 } } });
      await audit(tx, actorOf(by), "app", {
        action: "person.update",
        entityType: "person",
        entityId: input.id,
        summary: `Person changed: ${name}${phoneChanged ? ", phone changed" : ""}`,
        before: was,
        after: changes,
      });
      return done("saved");
    });
  } catch (err) {
    if (isUnique(err)) return refuse("personNameTaken", ["name"]);
    throw err;
  }
}

export async function switchPerson(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ name: string; active: boolean }[]>`SELECT "name", "active" FROM "people" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
    await tx.person.update({ where: { id }, data: { active, version: { increment: 1 }, updatedById: by.id } });
    let cleared = 0;
    if (!active) {
      await dropLink(tx, { personId: id }, actorOf(by), "app", "switched off");
      const r = await tx.vehicle.updateMany({ where: { defaultDriverId: id }, data: { defaultDriverId: null, version: { increment: 1 } } });
      cleared = r.count;
    }
    await audit(tx, actorOf(by), "app", {
      action: active ? "person.on" : "person.off",
      entityType: "person",
      entityId: id,
      summary: `${cur.name}: ${active ? "switched on" : "switched off"}${cleared ? `; no longer usual driver of ${cleared} vehicle(s)` : ""}`,
      before: { active: cur.active },
      after: { active },
    });
    return done(active ? "switchedOn" : "switchedOff");
  });
}

export interface VehicleInput {
  id?: unknown;
  name: unknown;
  number: unknown;
  driver: unknown;
  version?: unknown;
}

export async function saveVehicle(by: CurrentUser, input: VehicleInput): Promise<ActionResult> {
  const name = cleanPersonName(input.name);
  if (!name) return refuse("nameMissing", ["name"]);
  if (name.length > 120) return refuse("invalid", ["name"]);
  const number = cleanVehicleNumber(input.number);
  if (number.length > 30) return refuse("invalid", ["number"]);
  const driverId = typeof input.driver === "string" && input.driver ? input.driver : null;
  try {
    return await prisma.$transaction(async (tx) => {
      if (driverId) {
        const [d] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "people" WHERE "id" = ${driverId}::uuid AND "role" = 'driver' AND "active" FOR SHARE`;
        if (!d) return refuse("badDriver", ["driver"]);
      }
      if (typeof input.id !== "string" || !input.id) {
        const v = await tx.vehicle.create({ data: { name, number: number || null, defaultDriverId: driverId, createdById: by.id, updatedById: by.id }, select: { id: true } });
        await audit(tx, actorOf(by), "app", { action: "vehicle.create", entityType: "vehicle", entityId: v.id, summary: `Vehicle added: ${name}${number ? ` (${number})` : ""}`, after: { name, number: number || null, defaultDriverId: driverId } });
        return done("vehicleAdded");
      }
      const [cur] = await tx.$queryRaw<{ name: string; number: string | null; defaultDriverId: string | null; version: number }[]>`SELECT "name", "number", "defaultDriverId", "version" FROM "vehicles" WHERE "id" = ${input.id}::uuid FOR UPDATE`;
      if (!cur) return refuse("gone");
      if (String(cur.version) !== String(input.version)) return refuse("stale");
      if (cur.name === name && (cur.number ?? "") === number && cur.defaultDriverId === driverId) return done("saved");
      await tx.vehicle.update({ where: { id: input.id }, data: { name, number: number || null, defaultDriverId: driverId, version: { increment: 1 }, updatedById: by.id } });
      await audit(tx, actorOf(by), "app", {
        action: "vehicle.update",
        entityType: "vehicle",
        entityId: input.id,
        summary: `Vehicle changed: ${name}`,
        before: { name: cur.name, number: cur.number, defaultDriverId: cur.defaultDriverId },
        after: { name, number: number || null, defaultDriverId: driverId },
      });
      return done("saved");
    });
  } catch (err) {
    if (isUnique(err)) return refuse("vehicleNameTaken", ["name"]);
    throw err;
  }
}

export async function switchVehicle(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ name: string; active: boolean }[]>`SELECT "name", "active" FROM "vehicles" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
    await tx.vehicle.update({ where: { id }, data: { active, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: active ? "vehicle.on" : "vehicle.off", entityType: "vehicle", entityId: id, summary: `${cur.name}: ${active ? "switched on" : "switched off"}`, before: { active: cur.active }, after: { active } });
    return done(active ? "switchedOn" : "switchedOff");
  });
}
