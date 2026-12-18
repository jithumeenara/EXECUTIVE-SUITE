// How the System page reads the worker heartbeat (pure, so it can be tested).

/** The worker writes every 30 s; after this long without a beat it is treated as stopped. */
export const WORKER_STALE_MS = 3 * 60_000;

export type WorkerState = "running" | "stopped" | "never";

export function workerState(beatAt: Date | null | undefined, now = new Date()): WorkerState {
  if (!beatAt) return "never";
  return now.getTime() - beatAt.getTime() <= WORKER_STALE_MS ? "running" : "stopped";
}

export interface AgoWords {
  s: string;
  min: string;
  h: string;
  days: string;
}

const AGO_EN: AgoWords = { s: "{n} s ago", min: "{n} min ago", h: "{n} h ago", days: "{n} days ago" };

/** "12 s ago", "4 min ago", "3 h ago", "2 days ago" (or the same in the words given). */
export function agoText(then: Date, now = new Date(), w: AgoWords = AGO_EN): string {
  const say = (template: string, n: number) => template.replace("{n}", String(n));
  const s = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (s < 60) return say(w.s, s);
  const m = Math.round(s / 60);
  if (m < 60) return say(w.min, m);
  const h = Math.round(m / 60);
  if (h < 48) return say(w.h, h);
  return say(w.days, Math.round(h / 24));
}
