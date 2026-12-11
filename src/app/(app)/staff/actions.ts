"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, authorize, visibleExecutiveIds, type CurrentUser } from "@/lib/authz";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { enumOf, errorState, formObject, optionalDate, optionalText, optionalUuid, phone, requiredText, zodErrors, type FormState } from "@/lib/forms";

// Staff without a login (drivers, relief drivers, other helpers): one form for adding and editing.
// They serve the whole office, as drivers always have. Phone and licence numbers are stored
// encrypted and never written to the audit log. A Telegram link (made when they share their own
// number with the bot) ends when the number changes or they stop working here.

/** A PA who looks after no executive yet sees no staff, so may not change any either. */
async function noExecutives(user: CurrentUser): Promise<boolean> {
  const ids = await visibleExecutiveIds(user);
  return ids !== null && ids.length === 0;
}

const StaffSchema = z.object({
  id: optionalUuid,
  name: requiredText("Name", 120),
  phone,
  work: enumOf(["driver", "other"] as const, "work"),
  designation: optionalText(60),
  kind: enumOf(["PERSONAL", "RELIEF"] as const, "driver type").optional(),
  licenceNumber: optionalText(30),
  licenceExpiry: optionalDate("Licence valid until"),
  notes: optionalText(1000),
  active: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  /** When the form was shown (edit only): a save on top of someone else's newer change is refused. */
  shownAt: z.string().max(40).optional(),
});

export async function saveStaffMember(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    if (await noExecutives(user)) return { error: "You are not assigned to an executive yet." };
    const parsed = StaffSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const v = parsed.data;
    const isDriver = v.work === "driver";
    if (!isDriver && !v.designation) return { error: "Enter what they do.", fieldErrors: { designation: "Enter a designation, e.g. Gunman." } };
    // Licence details belong to drivers only; other staff keep none.
    const data = {
      name: v.name,
      phoneSealed: sealField(v.phone, FIELD.driverPhone),
      isDriver,
      designation: v.designation,
      kind: isDriver ? (v.kind ?? "PERSONAL") : "PERSONAL",
      licenceNumberSealed: isDriver ? sealField(v.licenceNumber, FIELD.driverLicence) : null,
      licenceExpiry: isDriver ? v.licenceExpiry : null,
      notes: v.notes,
      // A new person is active; the box is shown only when editing.
      active: v.id ? v.active : true,
    } as const;
    await prisma.$transaction(async (tx) => {
      if (!v.id) {
        const d = await tx.driver.create({ data });
        await audit(tx, { actorId: user.id, action: "driver.create", entityType: "driver", entityId: d.id, summary: `Added ${isDriver ? "driver" : "staff member"} ${data.name}` });
        return;
      }
      const before = await tx.driver.findUnique({ where: { id: v.id }, include: { telegramLink: { select: { id: true } } } });
      if (!before) throw new Error("missing");
      if (v.shownAt !== before.updatedAt.toISOString()) throw new Error("stale");
      await tx.driver.update({ where: { id: v.id }, data });
      // Someone who no longer drives (or works here) is no longer any vehicle's usual driver.
      if (!data.active || !isDriver) await tx.vehicle.updateMany({ where: { defaultDriverId: v.id }, data: { defaultDriverId: null } });
      const phoneChanged = openField(before.phoneSealed, FIELD.driverPhone) !== (v.phone ?? null);
      // The Telegram link was proven with the old number: a new number (or leaving) ends it.
      const endLink = Boolean(before.telegramLink) && (phoneChanged || !data.active);
      if (endLink) await tx.driverTelegramLink.deleteMany({ where: { driverId: v.id } });
      const changed = [
        before.name !== data.name && "name",
        phoneChanged && "phone",
        before.isDriver !== isDriver && (isDriver ? "now a driver" : "no longer a driver"),
        (before.designation ?? null) !== (data.designation ?? null) && "designation",
        isDriver && before.kind !== data.kind && (data.kind === "RELIEF" ? "relief driver" : "personal driver"),
        isDriver && openField(before.licenceNumberSealed, FIELD.driverLicence) !== (v.licenceNumber ?? null) && "licence number",
        before.licenceExpiry?.getTime() !== data.licenceExpiry?.getTime() && "licence date",
        before.active !== data.active && (data.active ? "made active" : "made inactive"),
        endLink && "Telegram link ended",
      ].filter(Boolean);
      await audit(tx, { actorId: user.id, action: "driver.update", entityType: "driver", entityId: v.id, summary: `Updated ${data.name}${changed.length ? ` (${changed.join(", ")})` : ""}` });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "missing") return { error: "This person is no longer on the list." };
    if (err instanceof Error && err.message === "stale") return { error: "Someone changed this person while you were editing. Reload the page and try again." };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/staff");
}

/** Office staff end a staff member's Telegram link (lost phone, left the job). */
export async function endStaffTelegram(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    if (await noExecutives(user)) return { error: "You are not assigned to an executive yet." };
    const parsed = z.object({ id: z.uuid() }).safeParse(formObject(formData));
    if (!parsed.success) return { error: "Choose a valid person." };
    const done = await prisma.$transaction(async (tx) => {
      const link = await tx.driverTelegramLink.findUnique({ where: { driverId: parsed.data.id }, include: { driver: { select: { name: true } } } });
      if (!link) return false;
      await tx.driverTelegramLink.delete({ where: { id: link.id } });
      await audit(tx, { actorId: user.id, action: "driver.telegram", entityType: "driver", entityId: parsed.data.id, summary: `Ended the Telegram link of ${link.driver.name}` });
      return true;
    });
    if (!done) return { error: "There is no Telegram link to end." };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
