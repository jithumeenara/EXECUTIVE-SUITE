"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, authorize } from "@/lib/authz";
import { errorState, formObject, optionalText, phone, requiredText, zodErrors, type FormState } from "@/lib/forms";

const coord = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `${label} must be between ${min} and ${max}.` });
        return z.NEVER;
      }
      return n;
    });

const VenueSchema = z.object({
  id: z.string().optional(),
  name: requiredText("Name", 160),
  address: optionalText(400),
  district: optionalText(80),
  latitude: coord(-90, 90, "Latitude"),
  longitude: coord(-180, 180, "Longitude"),
  contactName: optionalText(120),
  contactPhone: phone,
  notes: optionalText(1000),
});

export async function saveVenue(_: FormState, formData: FormData): Promise<FormState> {
  let id: string | undefined;
  try {
    const user = await authorize(MANAGERS);
    const parsed = VenueSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id: existingId, ...data } = parsed.data;
    if ((data.latitude === null) !== (data.longitude === null)) {
      return { error: "Enter both latitude and longitude, or neither.", fieldErrors: { longitude: "Enter both or neither." } };
    }

    // Duplicate check (same name and district, case-insensitive).
    const duplicate = await prisma.venue.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        district: data.district ? { equals: data.district, mode: "insensitive" } : null,
        ...(existingId ? { id: { not: existingId } } : {}),
      },
    });
    if (duplicate) return { error: "A venue with this name already exists in this district.", fieldErrors: { name: "Already exists." } };

    id = await prisma.$transaction(async (tx) => {
      if (existingId) {
        await tx.venue.update({ where: { id: existingId }, data });
        await audit(tx, { actorId: user.id, action: "venue.update", entityType: "venue", entityId: existingId, summary: `Updated venue “${data.name}”` });
        return existingId;
      }
      const v = await tx.venue.create({ data });
      await audit(tx, { actorId: user.id, action: "venue.create", entityType: "venue", entityId: v.id, summary: `Created venue “${data.name}”` });
      return v.id;
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/venues?saved=${id}`);
}

export async function deleteVenue(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = z.uuid().parse(formData.get("id"));
  await prisma.$transaction(async (tx) => {
    const v = await tx.venue.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "venue.delete", entityType: "venue", entityId: id, summary: `Deleted venue “${v.name}” (programmes keep their data, venue cleared)` });
  });
  revalidatePath("/", "layout");
  redirect("/venues");
}
