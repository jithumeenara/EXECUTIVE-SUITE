"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { OFFLINE_DAY_KEY, istTodayKey, parseOfflineDay, type OfflineDay } from "@/lib/offline-day";
import { formatTime } from "@/lib/time";
import { Badge, cn } from "@/components/ui";

/** Removes the saved copy (sign-out, sign-in page). */
export function clearOfflineDay() {
  try {
    localStorage.removeItem(OFFLINE_DAY_KEY);
  } catch {
    // Storage blocked: nothing saved.
  }
}

/** Dashboard: keep today's copy on this device and install the offline fallback page. */
export function SaveOfflineDay({ day }: { day: OfflineDay }) {
  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_DAY_KEY, JSON.stringify(day));
    } catch {
      // Private mode or storage full: the offline view is simply not available.
    }
    navigator.serviceWorker?.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, [day]);
  return null;
}

/** Removes a copy saved by another account on this device (no sign-out in between, e.g. an invite link). */
export function OfflineDayOwner({ userId }: { userId: string }) {
  useEffect(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_DAY_KEY);
      if (raw && (JSON.parse(raw) as { userId?: unknown })?.userId !== userId) clearOfflineDay();
    } catch {
      clearOfflineDay();
    }
  }, [userId]);
  return null;
}

/** Wipes the copy when the sign-in page opens (signed out, or the session ended). */
export function ClearOfflineDay() {
  useEffect(() => clearOfflineDay(), []);
  return null;
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function readOfflineDay(): OfflineDay | null {
  try {
    return parseOfflineDay(localStorage.getItem(OFFLINE_DAY_KEY), istTodayKey());
  } catch {
    return null;
  }
}

/** Shown on every page while the device is offline, with today's saved schedule. */
export function OfflineBanner() {
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  const [open, setOpen] = useState(false);
  if (!offline) return null;
  const day = readOfflineDay();
  return (
    <div role="status" className="print:hidden fixed inset-x-0 top-14 z-40 border-b border-warning-50 bg-warning-50 px-4 py-2 text-sm text-warning-600 lg:left-64 lg:top-0">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
        <WifiOff className="size-4 shrink-0" aria-hidden="true" />
        <span className="font-semibold">You are offline.</span>
        {day ? (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="font-semibold underline">
            {open ? "Hide" : "Show"} today’s schedule (saved {formatTime(new Date(day.savedAt))})
          </button>
        ) : (
          <span>Open the app once with a connection to keep today’s schedule on this device.</span>
        )}
      </div>
      {open && day && <OfflineList day={day} />}
    </div>
  );
}

function OfflineList({ day }: { day: OfflineDay }) {
  return (
    <div className="mx-auto mt-2 max-h-[70dvh] max-w-7xl overflow-auto rounded-lg border border-line bg-surface p-3 text-ink">
      <p className="text-xs text-muted">
        {day.executive} · read only · saved at {formatTime(new Date(day.savedAt))}. Changes made since then are not shown.
      </p>
      {day.items.length === 0 ? (
        <p className="mt-2">No programmes today.</p>
      ) : (
        <ol className="mt-2 divide-y divide-line">
          {day.items.map((i, n) => (
            <li key={n} className={cn("flex gap-3 py-2", i.cancelled && "opacity-60")}>
              <span className="w-24 shrink-0 font-semibold tabular-nums">
                {i.start}–{i.end}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block font-semibold", i.cancelled && "line-through")}>{i.title}</span>
                {i.venue && <span className="block text-muted">{i.venue}</span>}
                {i.leaveBy && <span className="block text-muted">Leave by {i.leaveBy} for the next programme</span>}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <Badge>{i.status}</Badge>
                {i.lateMinutes > 0 && <Badge tone="warning">Late by {i.lateMinutes} min</Badge>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
