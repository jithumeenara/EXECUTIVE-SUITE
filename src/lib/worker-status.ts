// How the System page reads the worker heartbeat (pure, so it can be tested).

/** The worker writes every 30 s; after this long without a beat it is treated as stopped. */
export const WORKER_STALE_MS = 3 * 60_000;

export type WorkerState = "running" | "stopped" | "never";

export function workerState(beatAt: Date | null | undefined, now = new Date()): WorkerState {
  if (!beatAt) return "never";
  return now.getTime() - beatAt.getTime() <= WORKER_STALE_MS ? "running" : "stopped";
}

/** "12 s ago", "4 min ago", "3 h ago", "2 days ago". */
export function agoText(then: Date, now = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
