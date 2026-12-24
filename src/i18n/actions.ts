"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { z } from "zod";
import { LOCALE_COOKIE, LOCALES } from "./locale";

/**
 * EN / മ switch. It works before sign-in too, so it does not call authorize(): it only sets this
 * browser's own language cookie and re-renders the caller's own page (refresh), never the shared
 * cache. When accounts arrive (phase 3) it also keeps the choice on the person's own account.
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
  refresh();
}
