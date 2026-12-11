"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/authz";
import { LOCALE_COOKIE, LOCALES } from "./index";

/**
 * EN / മ switch. Works before sign-in too (the login page has it), so it does not call
 * authorize(): it only sets this browser's own language cookie, and keeps the choice on the
 * signed-in person's own account. It re-renders only the caller's page (refresh), never
 * invalidates the shared cache, so calling it in a loop costs the caller alone.
 */
export async function setLanguage(formData: FormData): Promise<void> {
  const parsed = z.enum(LOCALES).safeParse(formData.get("locale"));
  if (!parsed.success) return;
  const locale = parsed.data;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  try {
    const user = await getCurrentUser();
    // Only when it changes, so repeated taps do not write.
    if (user) await prisma.user.updateMany({ where: { id: user.id, locale: { not: locale } }, data: { locale } });
  } catch {
    // The cookie is enough for this browser; the account copy is a convenience.
  }
  refresh();
}
