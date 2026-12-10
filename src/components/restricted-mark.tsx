import { ShieldAlert } from "lucide-react";
import { formatDateTime } from "@/lib/time";

/**
 * "Restricted" marking for printable sheets (day report, programme brief).
 * On screen: a notice line. On paper: the same line plus a faint diagonal watermark with the
 * reader's name and the time it was printed, repeated on every page, so a copy left behind
 * or photographed shows whose it was.
 */
export function RestrictedMark({ name, at }: { name: string; at: Date }) {
  const stamp = `RESTRICTED · ${name} · ${formatDateTime(at)}`;
  return (
    <>
      <p className="mb-4 flex items-start gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 print:border-ink print:bg-transparent print:text-ink">
        <ShieldAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
        <span>
          RESTRICTED. Prepared for {name} on {formatDateTime(at)}. Do not forward or leave copies behind.
        </span>
      </p>
      <div aria-hidden="true" data-watermark className="pointer-events-none fixed inset-0 z-50 hidden select-none overflow-hidden print:block">
        <div className="absolute left-1/2 top-1/2 flex w-[180%] -translate-x-1/2 -translate-y-1/2 -rotate-[30deg] flex-col items-center gap-40">
          {Array.from({ length: 5 }, (_, i) => (
            <p key={i} className="whitespace-nowrap text-3xl font-bold tracking-widest text-ink/10">
              {stamp}
            </p>
          ))}
        </div>
      </div>
    </>
  );
}
