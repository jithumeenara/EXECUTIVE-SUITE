// The states of a programme, as the prototypes colour them, and "now" (owner, 26 Dec 2026):
// done = attended, now = on now, next = upcoming, ask = over and not marked, no = not attended or cancelled,
// put = postponed.
export const STATUSES = ["done", "now", "next", "ask", "no", "put"] as const;
export type Status = (typeof STATUSES)[number];

/** Class that sets the status colours (--t tint, --k ink, --c main) for everything inside. */
export const statusClass = (s: Status) => `st-${s}`;

const STATUS_PATHS: Record<Status, React.ReactNode> = {
  done: <path pathLength={1} d="M3 8.5l3.2 3L13 4.5" />,
  now: (
    <>
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="1.6" fill="currentColor" />
    </>
  ),
  next: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2.2 1.5" />
    </>
  ),
  ask: <path d="M8 3v6M8 12.6v.1" />,
  no: <path d="M4 4l8 8M12 4l-8 8" />,
  put: <path d="M2.5 8h10M9 4.5L12.5 8 9 11.5" />,
};

export function StatusIcon({ status }: { status: Status }) {
  return (
    <svg className="si" viewBox="0 0 16 16" aria-hidden="true">
      {STATUS_PATHS[status]}
    </svg>
  );
}

export function StatusDot({ status }: { status: Status }) {
  return <i className={`dot ${statusClass(status)}`} aria-hidden="true" />;
}
