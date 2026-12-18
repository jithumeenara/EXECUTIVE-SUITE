import type { ChangeLogEntry } from "@/server/change-log";
import { formatDateTime } from "@/lib/time";

function Rows({ entries }: { entries: ChangeLogEntry[] }) {
  return (
    <ol className="divide-y divide-line text-sm">
      {entries.map((c) => (
        <li key={c.id} className="grid gap-0.5 py-2 sm:grid-cols-[10rem_1fr] sm:gap-3 print:break-inside-avoid">
          <time dateTime={c.at.toISOString()} className="tabular-nums text-muted">
            {formatDateTime(c.at)}
          </time>
          <p className="min-w-0 break-words">
            {c.summary} {c.actor && <span className="text-muted">· {c.actor}</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** Change log (newest first): the latest few, the rest folded away (and left off paper). */
export function ChangeList({ entries, show = 15 }: { entries: ChangeLogEntry[]; show?: number }) {
  if (entries.length === 0) return <p className="text-sm text-muted">No changes recorded.</p>;
  const older = entries.slice(show);
  return (
    <>
      <Rows entries={entries.slice(0, show)} />
      {older.length > 0 && (
        <details className="mt-2 print:hidden">
          <summary className="cursor-pointer py-2 text-sm font-semibold text-brand-700">Show {older.length} earlier changes</summary>
          <Rows entries={older} />
        </details>
      )}
    </>
  );
}
