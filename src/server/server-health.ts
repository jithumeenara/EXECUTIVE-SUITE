import "server-only";
import { readFile, statfs } from "node:fs/promises";
import { connect } from "node:tls";
import { prisma } from "@/lib/db";
import { BackupStatus, healthLines, type HealthLine } from "@/lib/server-health";
import { istDateKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { uploadDir } from "@/server/attachments";
import { notify } from "@/server/notices";
import { MAX_AGE_MS, MAX_ATTEMPTS } from "@/server/telegram/outbox";

// What the System page shows about the server, and what the Global Administrator is told when it
// goes wrong (src/lib/server-health.ts judges it).

/** Null when no backups are set up here. A file that cannot be read counts as "no good backup". */
async function backupStatus(): Promise<BackupStatus | null> {
  const file = process.env.BACKUP_STATUS_FILE?.trim();
  if (!file) return null;
  try {
    return BackupStatus.parse(JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8")));
  } catch {
    return {};
  }
}

/** When the certificate of this very site ends (its own address from the settings, never another one). */
async function certificateEnds(): Promise<Date | null> {
  const url = URL.parse(process.env.BETTER_AUTH_URL ?? "");
  if (url?.protocol !== "https:") return null;
  return new Promise((done) => {
    // An expired one must be seen too, so it is read and not judged here. Nothing is sent.
    const socket = connect({ host: url.hostname, port: Number(url.port || 443), servername: url.hostname, rejectUnauthorized: false, timeout: 4000 }, () => {
      const ends = new Date(socket.getPeerCertificate().valid_to);
      socket.destroy();
      done(Number.isNaN(ends.getTime()) ? null : ends);
    });
    for (const e of ["error", "timeout"] as const) socket.on(e, () => (socket.destroy(), done(null)));
  });
}

export async function serverHealth(now = new Date()): Promise<HealthLine[]> {
  const [backup, ends, queue, disk] = await Promise.all([
    backupStatus(),
    certificateEnds(),
    prisma.notification.aggregate({
      where: { telegramSentAt: null, telegramAttempts: { lt: MAX_ATTEMPTS }, createdAt: { gt: new Date(now.getTime() - MAX_AGE_MS) }, user: { OR: [{ banned: false }, { banned: null }], telegramLink: { isNot: null } } },
      _count: true,
      _min: { createdAt: true },
    }),
    statfs(/*turbopackIgnore: true*/ uploadDir()).catch(() => null),
  ]);
  return healthLines({ backup, certificateEnds: ends, queue: { waiting: queue._count, oldest: queue._min.createdAt }, disk: disk && { freeBytes: disk.bavail * disk.bsize, totalBytes: disk.blocks * disk.bsize } }, now);
}

/** Run by the worker: tells the Global Administrator once a day what is wrong with the server. */
export async function runHealthAlerts(now = new Date()): Promise<number> {
  // Development has no backups and no certificate: only a server with a status file is watched.
  if (!process.env.BACKUP_STATUS_FILE?.trim()) return 0;
  const bad = (await serverHealth(now)).filter((l) => l.state === "bad");
  if (bad.length === 0) return 0;
  return prisma.$transaction(async (tx) => {
    const key = `health:${istDateKey(now)}:${bad.map((l) => l.id).join("+")}`;
    if ((await tx.reminderLog.createMany({ data: [{ key }], skipDuplicates: true })).count === 0) return 0;
    const admins = await tx.user.findMany({ where: { role: "superadmin", deletedAt: null }, select: { id: true } });
    return notify(tx, admins.map((a) => a.id), {
      kind: "system.health",
      severity: "critical",
      href: "/settings/system#section-health",
      say: ({ health: t }) => ({ title: fmt(t.alertTitle, { what: bad.map((l) => t[l.id]).join(", ") }), body: fmt(t.alertBody, { detail: bad.flatMap((l) => l.detail ?? []).join(" ") }).trim() }),
    });
  });
}
