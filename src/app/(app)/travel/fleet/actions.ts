"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, authorize } from "@/lib/authz";
import { normaliseRegistration } from "@/lib/fleet";
import { errorState, formObject, optionalDate, optionalText, optionalUuid, requiredText, zodErrors, type FormState } from "@/lib/forms";

// Vehicles the office books. Office staff only. Drivers are added and edited under Staff
// (src/app/(app)/staff/actions.ts).

const active = z
  .string()
  .optional()
  .transform((v) => v === "on");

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
    if (data.defaultDriverId && !(await prisma.driver.findFirst({ where: { id: data.defaultDriverId, active: true, isDriver: true }, select: { id: true } }))) {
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
