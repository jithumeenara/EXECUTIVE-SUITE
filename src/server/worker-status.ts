import "server-only";
import { prisma } from "@/lib/db";
import { workerState, type WorkerState } from "@/lib/worker-status";

export const WORKER_NAME = "worker";

/** The database clock, so a worker on another machine with a wrong clock is still judged right. */
async function dbNow(): Promise<Date> {
  const [row] = await prisma.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
  return row.now;
}

/** Called by scripts/worker.ts every 30 seconds. */
export async function beat(startedAt: Date, detail: string) {
  const now = await dbNow();
  await prisma.workerHeartbeat.upsert({
    where: { name: WORKER_NAME },
    create: { name: WORKER_NAME, startedAt, beatAt: now, detail: detail.slice(0, 200) },
    update: { startedAt, beatAt: now, detail: detail.slice(0, 200) },
  });
}

export async function workerStatus(): Promise<{ state: WorkerState; beatAt: Date | null; startedAt: Date | null; detail: string | null; now: Date }> {
  const [row, now] = await Promise.all([prisma.workerHeartbeat.findUnique({ where: { name: WORKER_NAME } }), dbNow()]);
  return { state: workerState(row?.beatAt, now), beatAt: row?.beatAt ?? null, startedAt: row?.startedAt ?? null, detail: row?.detail ?? null, now };
}
