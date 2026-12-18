// How the System page judges the server (pure): backups, the restore drill, the certificate, the
// queue to Telegram and the space on the disk.
import { z } from "zod";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** A night without a backup: the next one is late by more than two hours. */
export const BACKUP_LATE_MS = 26 * HOUR;
/** The changes of the day are saved every five minutes. */
export const CHANGES_LATE_MS = HOUR;
/** A restore drill once a month. */
export const DRILL_LATE_MS = 40 * DAY;
export const CERTIFICATE_SOON_DAYS = 14;
export const DISK_LOW_PERCENT = 10;
/** A message that waits longer than this: something is wrong with Telegram or the worker. */
export const QUEUE_LATE_MS = 15 * 60_000;

const job = z.object({ ok: z.boolean(), at: z.coerce.date(), lastGood: z.coerce.date().nullable(), error: z.string().max(400).optional(), bytes: z.number().optional(), nights: z.number().optional(), tables: z.number().optional(), seconds: z.number().optional(), offsite: z.string().nullable().optional() });
/** What scripts/backup/backup.mjs writes (BACKUP_STATUS_FILE). */
export const BackupStatus = z.object({ night: job.optional(), base: job.optional(), changes: job.optional(), drill: job.optional() });
export type BackupStatus = z.infer<typeof BackupStatus>;

export interface HealthInput {
  /** Null: no backups are set up on this computer (development). */
  backup: BackupStatus | null;
  /** Null: the site is not on HTTPS here, or could not be looked at. */
  certificateEnds: Date | null;
  queue: { waiting: number; oldest: Date | null };
  disk: { freeBytes: number; totalBytes: number } | null;
}

export type HealthId = "backup" | "changes" | "drill" | "certificate" | "queue" | "disk";
export interface HealthLine {
  id: HealthId;
  /** "off": not set up here; nothing to worry about, and nothing to rely on. */
  state: "ok" | "bad" | "off";
  /** The time, number of days or percent the line is about. */
  at: Date | null;
  value: number | null;
  detail: string | null;
}

export function healthLines(h: HealthInput, now: Date): HealthLine[] {
  const line = (id: HealthId, state: HealthLine["state"], x: Partial<HealthLine> = {}): HealthLine => ({ id, state, at: null, value: null, detail: null, ...x });
  const since = (d: Date) => now.getTime() - d.getTime();
  const of = (id: HealthId, j: BackupStatus[keyof BackupStatus], late: number) =>
    !h.backup ? line(id, "off") : line(id, j?.lastGood && j.ok && since(j.lastGood) <= late ? "ok" : "bad", { at: j?.lastGood ?? null, detail: j && !j.ok ? (j.error ?? null) : null });
  const days = h.certificateEnds && Math.floor((h.certificateEnds.getTime() - now.getTime()) / DAY);
  const free = h.disk && Math.round((h.disk.freeBytes / h.disk.totalBytes) * 100);
  return [
    of("backup", h.backup?.night, BACKUP_LATE_MS),
    of("changes", h.backup?.changes, CHANGES_LATE_MS),
    of("drill", h.backup?.drill, DRILL_LATE_MS),
    days === null ? line("certificate", "off") : line("certificate", days >= CERTIFICATE_SOON_DAYS ? "ok" : "bad", { at: h.certificateEnds, value: days }),
    line("queue", h.queue.oldest && since(h.queue.oldest) > QUEUE_LATE_MS ? "bad" : "ok", { at: h.queue.oldest, value: h.queue.waiting }),
    free === null ? line("disk", "off") : line("disk", free >= DISK_LOW_PERCENT ? "ok" : "bad", { value: free }),
  ];
}
