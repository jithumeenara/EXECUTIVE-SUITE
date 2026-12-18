"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { EVERYONE, authorize } from "@/lib/authz";
import { formObject } from "@/lib/forms";
import { sameSiteHref } from "@/lib/safe-href";

// Each user changes only their own notifications (userId comes from the session, never the form).

export async function markNotificationRead(formData: FormData) {
  const user = await authorize(EVERYONE);
  const { id } = z.object({ id: z.uuid() }).parse(formObject(formData));
  await prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
}

/** "Open": counts as read, then goes to the notice's own page (read from the database, same site only). */
export async function openNotification(formData: FormData) {
  const user = await authorize(EVERYONE);
  const { id } = z.object({ id: z.uuid() }).parse(formObject(formData));
  const n = await prisma.notification.findFirst({ where: { id, userId: user.id }, select: { href: true } });
  if (!n) return;
  await prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
  const href = sameSiteHref(n.href) ?? "/notifications";
  redirect(href);
}

export async function markAllNotificationsRead() {
  const user = await authorize(EVERYONE);
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
}
