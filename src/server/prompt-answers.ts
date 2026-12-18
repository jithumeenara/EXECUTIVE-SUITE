import "server-only";
import { prisma } from "@/lib/db";

// Answer times for the reports (RPT-06): when a Telegram question was sent (the message's own date)
// and when somebody answered it. Only answers that changed something are recorded.

export type PromptKind = "start" | "over" | "departed" | "arrived" | "station";

export async function recordAnswer(a: { kind: PromptKind; askedAt: Date | null; who: { userId: string | null; driverId: string | null }; programmeId?: string; journeyId?: string; segmentId?: string }) {
  if (!a.askedAt) return;
  const answeredAt = new Date();
  // A question older than a day, or a date from the future, is not a real waiting time.
  if (a.askedAt > answeredAt || answeredAt.getTime() - a.askedAt.getTime() > 24 * 3600_000) return;
  try {
    const executiveId = a.programmeId
      ? (await prisma.programme.findUnique({ where: { id: a.programmeId }, select: { executiveId: true } }))?.executiveId
      : a.journeyId
        ? (await prisma.journey.findUnique({ where: { id: a.journeyId }, select: { executiveId: true } }))?.executiveId
        : a.segmentId
          ? (await prisma.journeySegment.findUnique({ where: { id: a.segmentId }, select: { journey: { select: { executiveId: true } } } }))?.journey.executiveId
          : undefined;
    if (!executiveId) return;
    await prisma.promptAnswer.create({ data: { executiveId, kind: a.kind, userId: a.who.userId, driverId: a.who.driverId, askedAt: a.askedAt, answeredAt } });
  } catch (err) {
    // A report figure is never worth failing the answer itself.
    console.error("Could not record an answer time:", err instanceof Error ? err.message : err);
  }
}
