import "server-only";
import { prisma } from "@/lib/db";

const NAME = "worker";
/** No sign of life for this long: stopped. */
const STOPPED_MS = 3 * 60_000;

/** Called by scripts/worker.ts every 30 seconds. */
export async function beat(startedAt: Date, detail: string) {
  const row = { startedAt, beatAt: new Date(), detail: detail.slice(0, 200) };
  await prisma.workerHeartbeat.upsert({ where: { name: NAME }, create: { name: NAME, ...row }, update: row });
}

/** `telegram` is one of TELEGRAM_STATES, as the worker last wrote it. */
export async function workerStatus(now: Date): Promise<{ running: boolean; telegram: string | null }> {
  const row = await prisma.workerHeartbeat.findUnique({ where: { name: NAME } });
  const running = !!row && now.getTime() - row.beatAt.getTime() < STOPPED_MS;
  return { running, telegram: running ? row.detail : null };
}
