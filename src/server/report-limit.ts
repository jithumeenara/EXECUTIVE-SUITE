import "server-only";

// A person may download at most 20 files a minute (a file reads a whole period). In memory, kept on
// globalThis: one office server. Used by /api/reports.

const LIMIT = 20;
const WINDOW_MS = 60_000;
const MAX_KEPT = 2_000;

const kept = globalThis as unknown as { esReportDownloads?: Map<string, number[]> };
kept.esReportDownloads ??= new Map();
const seen = kept.esReportDownloads;

/** Counts one download for this login; false = too many in the last minute. */
export function takeDownload(userId: string, now = Date.now()): boolean {
  const recent = (seen.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    seen.set(userId, recent);
    return false;
  }
  recent.push(now);
  seen.set(userId, recent);
  if (seen.size > MAX_KEPT) for (const [k, v] of seen) if (v.every((t) => now - t >= WINDOW_MS)) seen.delete(k);
  return true;
}
