import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { oneLine } from "@/lib/schedule-alerts";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { dictionaryFor } from "@/i18n/server";

export interface Notice {
  kind: string;
  severity?: "info" | "warning" | "critical";
  href?: string;
  /** False: for the app only, never forwarded to Telegram (sign-in and link notices). */
  forward?: boolean;
  /** The words, made once for each language: a short title (it also goes to Telegram) and the detail. */
  say: (t: Dictionary, locale: Locale) => { title: string; body: string };
}

/** A bell notice for each of these people, in the language each of them chose. Returns how many. */
export async function notify(tx: Prisma.TransactionClient | typeof prisma, userIds: (string | null | undefined)[], notice: Notice): Promise<number> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return 0;
  const users = await tx.user.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, locale: true } });
  const words = new Map<Locale, { title: string; body: string }>();
  const said = (locale: Locale) => {
    const w = words.get(locale) ?? notice.say(dictionaryFor(locale), locale);
    words.set(locale, w);
    return w;
  };
  const { count } = await tx.notification.createMany({
    data: users.map((u) => {
      const { title, body } = said(isLocale(u.locale) ? u.locale : DEFAULT_LOCALE);
      return { userId: u.id, kind: notice.kind, severity: notice.severity ?? "info", title: oneLine(title).slice(0, 250), body: body.slice(0, 1000), href: notice.href ?? null, ...(notice.forward === false ? { telegramAttempts: 99 } : {}) };
    }),
  });
  return count;
}
