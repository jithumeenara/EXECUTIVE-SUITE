"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, authorize } from "@/lib/authz";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { normaliseRegistration } from "@/lib/fleet";
import { errorState, formObject, optionalDate, optionalText, optionalUuid, phone, requiredText, zodErrors, type FormState } from "@/lib/forms";

// Drivers and vehicles the office books. Office staff only. Phone and licence numbers are stored
// encrypted and never written to the audit log.

const active = z
  .string()
  .optional()
  .transform((v) => v === "on");

const DriverSchema = z.object({
  id: optionalUuid,
  name: requiredText("Name", 120),
  phone,
  licenceNumber: optionalText(30),
  licenceExpiry: optionalDate("Licence valid until"),
  notes: optionalText(1000),
  active,
});

export async function saveDriver(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = DriverSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, phone: phoneNumber, licenceNumber, ...rest } = parsed.data;
    const data = { ...rest, phoneSealed: sealField(phoneNumber, FIELD.driverPhone), licenceNumberSealed: sealField(licenceNumber, FIELD.driverLicence) };
    await prisma.$transaction(async (tx) => {
      if (id) {
        const before = await tx.driver.findUnique({ where: { id } });
        if (!before) throw new Error("missing");
        await tx.driver.update({ where: { id }, data });
        // An inactive driver is no longer any vehicle's usual driver.
        if (!data.active) await tx.vehicle.updateMany({ where: { defaultDriverId: id }, data: { defaultDriverId: null } });
        const changed = [
          before.name !== data.name && "name",
          openField(before.phoneSealed, FIELD.driverPhone) !== (phoneNumber ?? null) && "phone",
          openField(before.licenceNumberSealed, FIELD.driverLicence) !== (licenceNumber ?? null) && "licence number",
          before.licenceExpiry?.getTime() !== data.licenceExpiry?.getTime() && "licence date",
          before.active !== data.active && (data.active ? "made active" : "made inactive"),
        ].filter(Boolean);
        await audit(tx, { actorId: user.id, action: "driver.update", entityType: "driver", entityId: id, summary: `Updated driver ${data.name}${changed.length ? ` (${changed.join(", ")})` : ""}` });
      } else {
        const d = await tx.driver.create({ data });
        await audit(tx, { actorId: user.id, action: "driver.create", entityType: "driver", entityId: d.id, summary: `Added driver ${data.name}` });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message === "missing") return { error: "This driver no longer exists." };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/travel/fleet");
}

const VehicleSchema = z.object({
  id: optionalUuid,
  registration: requiredText("Registration number", 20)
    .transform(normaliseRegistration)
    .pipe(z.string().regex(/^[A-Z0-9 ]{4,15}$/, "Enter the registration number, e.g. KL 01 AB 1234.")),
  model: optionalText(80),
  seats: z
    .string()
    .optional()
    .transform((v, ctx) => {
      const t = (v ?? "").trim();
      if (!t) return null;
      const n = Number(t);
      if (!Number.isInteger(n) || n < 1 || n > 60) {
        ctx.addIssue({ code: "custom", message: "Seats: enter a number from 1 to 60." });
        return z.NEVER;
      }
      return n;
    }),
  owner: optionalText(120),
  insuranceExpiry: optionalDate("Insurance valid until"),
  fitnessExpiry: optionalDate("Fitness certificate valid until"),
  pucExpiry: optionalDate("PUC valid until"),
  permitExpiry: optionalDate("Permit valid until"),
  defaultDriverId: optionalUuid,
  notes: optionalText(1000),
  active,
});

export async function saveVehicle(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = VehicleSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...data } = parsed.data;
    if (data.defaultDriverId && !(await prisma.driver.findFirst({ where: { id: data.defaultDriverId, active: true }, select: { id: true } }))) {
      return { error: "Choose an active driver.", fieldErrors: { defaultDriverId: "Choose an active driver." } };
    }
    const clash = await prisma.vehicle.findUnique({ where: { registration: data.registration }, select: { id: true } });
    if (clash && clash.id !== id) return { error: "This vehicle is already in the list.", fieldErrors: { registration: "This vehicle is already in the list." } };
    await prisma.$transaction(async (tx) => {
      if (id) {
        const res = await tx.vehicle.updateMany({ where: { id }, data });
        if (res.count === 0) throw new Error("missing");
        await audit(tx, { actorId: user.id, action: "vehicle.update", entityType: "vehicle", entityId: id, summary: `Updated vehicle ${data.registration}`, data: { active: data.active } });
      } else {
        const v = await tx.vehicle.create({ data });
        await audit(tx, { actorId: user.id, action: "vehicle.create", entityType: "vehicle", entityId: v.id, summary: `Added vehicle ${data.registration}` });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message === "missing") return { error: "This vehicle no longer exists." };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/travel/fleet");
}
