"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { SYSTEM_ADMINS, authorize } from "@/lib/authz";
import { SCHEDULE_RANGES, TRAVEL_SCOPES } from "@/lib/staff-access";
import { errorState, formObject, optionalText, optionalUuid, requiredText, zodErrors, type FormState } from "@/lib/forms";

// System configuration → Staff categories (Global Administrator only): the kinds of staff the
// office adds in Settings → Staff. A licence name makes the staff form ask for a licence number
// and date; "drives" puts the people in the driver lists for journeys and vehicles.

/** The Prisma error code (P2002 unique, P2003 foreign key), if any. */
const prismaCode = (err: unknown) => (err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : null);

const tick = z
  .string()
  .optional()
  .transform((v) => v === "on");

const CategorySchema = z.object({
  id: optionalUuid,
  name: requiredText("Name", 40),
  nameMl: optionalText(60),
  licenceLabel: optionalText(40),
  licenceLabelMl: optionalText(60),
  drives: tick,
  // First choices when someone in this category gets a login (settings/staff/access-fields.tsx).
  range: z.enum(SCHEDULE_RANGES, "Choose which days."),
  travel: z.enum(TRAVEL_SCOPES, "Choose which trips."),
  markTrips: tick,
  markProgrammes: tick,
  seeContacts: tick,
  // Never an Admin: that is decided for one person, not for a category.
  kind: z.enum(["limited", "pa"], "Choose what the login is for."),
});

export async function saveStaffCategory(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = CategorySchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, range, travel, markTrips, markProgrammes, seeContacts, kind, ...own } = parsed.data;
    const login = { accessRange: range, accessTravel: travel, accessMarkTrips: markTrips, accessMarkProgrammes: markProgrammes, accessContacts: seeContacts, accessWorksAsPa: kind === "pa" };
    const data = { ...own, ...login };
    const same = await prisma.staffCategory.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
    if (same) return { error: "There is already a category with this name.", fieldErrors: { name: "Already in the list." } };
    // (The unique index on lower(name) refuses a duplicate added at the same moment: P2002 below.)
    await prisma.$transaction(async (tx) => {
      if (!id) {
        const c = await tx.staffCategory.create({ data });
        await audit(tx, { actorId: actor.id, action: "staff.category", entityType: "staffCategory", entityId: c.id, summary: `Added staff category ${data.name}` });
        return;
      }
      // Lock the category: a staff save into it (which reads it FOR SHARE) waits, then sees the change.
      await tx.$queryRaw`SELECT id FROM staff_categories WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.staffCategory.findUnique({ where: { id } });
      if (!before) throw new Error("missing");
      await tx.staffCategory.update({ where: { id }, data });
      if (before.drives !== data.drives) {
        // The people in this category join or leave the driver lists with it.
        await tx.driver.updateMany({ where: { categoryId: id }, data: { isDriver: data.drives } });
        if (!data.drives) await tx.vehicle.updateMany({ where: { defaultDriver: { categoryId: id } }, data: { defaultDriverId: null } });
      }
      // No licence any more: its people's licence numbers and dates go too (said in the audit line).
      const licenceDropped = Boolean(before.licenceLabel) && !data.licenceLabel;
      const cleared = licenceDropped
        ? (await tx.driver.updateMany({ where: { categoryId: id, OR: [{ licenceNumberSealed: { not: null } }, { licenceExpiry: { not: null } }] }, data: { licenceNumberSealed: null, licenceExpiry: null } })).count
        : 0;
      const changed = [
        before.name !== data.name && `name: ${data.name}`,
        (before.nameMl ?? null) !== data.nameMl && "Malayalam name",
        (before.licenceLabel ?? null) !== data.licenceLabel && `licence: ${data.licenceLabel ?? "none"}`,
        (before.licenceLabelMl ?? null) !== data.licenceLabelMl && "Malayalam licence name",
        before.drives !== data.drives && (data.drives ? "drives" : "does not drive"),
        (Object.keys(login) as (keyof typeof login)[]).some((k) => before[k] !== login[k]) && "login choices",
        cleared > 0 && `licence details of ${cleared} ${cleared === 1 ? "person" : "people"} removed`,
      ].filter(Boolean);
      await audit(tx, { actorId: actor.id, action: "staff.category", entityType: "staffCategory", entityId: id, summary: `Updated staff category ${before.name}${changed.length ? ` (${changed.join(", ")})` : ""}` });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "missing") return { error: "This category no longer exists." };
    if (prismaCode(err) === "P2002") return { error: "There is already a category with this name.", fieldErrors: { name: "Already in the list." } };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** A category nobody is in may be removed; one in use must be emptied first. */
export async function deleteStaffCategory(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = z.object({ id: z.uuid() }).safeParse(formObject(formData));
    if (!parsed.success) return { error: "Choose a valid category." };
    const result = await prisma.$transaction(async (tx) => {
      const c = await tx.staffCategory.findUnique({ where: { id: parsed.data.id }, include: { _count: { select: { drivers: true, profiles: true } } } });
      if (!c) return "missing" as const;
      const used = c._count.drivers + c._count.profiles;
      if (used > 0) return used;
      await tx.staffCategory.delete({ where: { id: c.id } });
      await audit(tx, { actorId: actor.id, action: "staff.category", entityType: "staffCategory", entityId: c.id, summary: `Removed staff category ${c.name}` });
      return 0;
    });
    if (result === "missing") return { error: "This category no longer exists." };
    if (result > 0) return { error: `${result} ${result === 1 ? "person is" : "people are"} in this category. Move them to another category first.` };
  } catch (err) {
    if (prismaCode(err) === "P2003") return { error: "Someone was just added to this category. Move them first." };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
