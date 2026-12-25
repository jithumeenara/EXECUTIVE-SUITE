"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { HOME_VIEWS } from "@/lib/home-view";

/** Sign out of this device. */
export async function signOut() {
  await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
  redirect("/login");
}

/** What the app opens with: the caller's own login only, like the language (no history entry). */
export async function saveHomeView(view: unknown): Promise<boolean> {
  const user = await authorize();
  const homeView = HOME_VIEWS.find((v) => v === view);
  if (!homeView) return false;
  await prisma.user.update({ where: { id: user.id }, data: { homeView } });
  revalidatePath("/", "layout");
  return true;
}
