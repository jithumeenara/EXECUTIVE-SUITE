"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { LOCALE_COOKIE, LOCALES } from "./locale";

/**
 * EN / മ switch. It works before sign-in too, so it does not call authorize(): it only sets this
 * browser's own language cookie, the caller's own account's language when signed in, and re-renders
 * the caller's own page (refresh), never the shared cache.
 */
export async function setLanguage(formData: FormData): Promise<void> {
  const parsed = z.enum(LOCALES).safeParse(formData.get("locale"));
  if (!parsed.success) return;
  (await cookies()).set(LOCALE_COOKIE, parsed.data, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  // A signed-in login keeps it too: Telegram and phone alerts speak the same language.
  const user = await getCurrentUser().catch(() => null);
  if (user && user.locale !== parsed.data) await prisma.user.update({ where: { id: user.id }, data: { locale: parsed.data } });
  refresh();
}
