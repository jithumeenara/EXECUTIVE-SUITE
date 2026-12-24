import "server-only";
import type { Where } from "@/components/where-now";
import type { Locale } from "@/i18n/locale";
import { dictionaryFor } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { formatDate, formatTime } from "@/lib/time";

// "Where now" from what was marked, never live location. Until the Kerala / Delhi rule of
// phase 9 is built it says "not known now" with the last place marked attended, so nothing is
// guessed.
export async function whereNow(locale: Locale): Promise<Where> {
  const last = await prisma.programme.findFirst({
    where: { status: "attended", kind: { not: "private" }, place: { isNot: null } },
    orderBy: { statusAt: { sort: "desc", nulls: "last" } },
    select: { statusAt: true, endsAt: true, place: { select: { name: true } } },
  });
  const next = await prisma.programme.findFirst({
    where: { startsAt: { gt: new Date() }, status: "planned", kind: { not: "private" }, OR: [{ invitation: null }, { invitation: "accepted" }] },
    orderBy: { startsAt: "asc" },
    select: { title: true },
  });
  if (!last?.place) return { kind: "unknown", place: "–", when: dictionaryFor(locale).calendar.notKnown, next: next?.title };
  const at = last.statusAt ?? last.endsAt;
  return { kind: "unknown", place: last.place.name, when: `${formatDate(at)}, ${formatTime(at)}`, next: next?.title };
}
