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

export interface BackupState {
  /** The last one that was written and could be opened again. */
  at: Date | null;
  bytes: number;
  /** The last try did not work. */
  failedAt: Date | null;
  /** No good one for 26 hours (one is made every night), or the last try failed. */
  bad: boolean;
}

/** What deploy/backup.sh wrote about the nightly copy. */
export async function backupState(now: Date): Promise<BackupState> {
  const rows = await prisma.workerHeartbeat.findMany({ where: { name: { in: ["backup", "backup-failed"] } } });
  const ok = rows.find((r) => r.name === "backup");
  const failed = rows.find((r) => r.name === "backup-failed");
  const failedAt = failed && (!ok || failed.beatAt > ok.beatAt) ? failed.beatAt : null;
  return { at: ok?.beatAt ?? null, bytes: Number(ok?.detail) || 0, failedAt, bad: !!failedAt || !ok || now.getTime() - ok.beatAt.getTime() > 26 * 3_600_000 };
}

/** `telegram` is one of TELEGRAM_STATES, as the worker last wrote it. */
export async function workerStatus(now: Date): Promise<{ running: boolean; telegram: string | null }> {
  const row = await prisma.workerHeartbeat.findUnique({ where: { name: NAME } });
  const running = !!row && now.getTime() - row.beatAt.getTime() < STOPPED_MS;
  return { running, telegram: running ? row.detail : null };
}
