"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { EVERYONE, authorize } from "@/lib/authz";
import { formObject } from "@/lib/forms";

// Each user changes only their own notifications (userId comes from the session, never the form).

export async function markNotificationRead(formData: FormData) {
  const user = await authorize(EVERYONE);
  const { id } = z.object({ id: z.uuid() }).parse(formObject(formData));
  await prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
}

export async function markAllNotificationsRead() {
  const user = await authorize(EVERYONE);
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
}
