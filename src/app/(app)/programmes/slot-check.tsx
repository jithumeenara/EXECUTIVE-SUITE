"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Car } from "lucide-react";
import { AlertBar } from "@/components/alert-bar";
import { TextAreaField, useFormCtx } from "@/components/form";
import { fmt } from "@/i18n";
import { useLocale, useT } from "@/i18n/client";
import { longDay } from "@/i18n/dates";

interface CheckResult {
  dateKey: string;
  others: { title: string; time: string; venue: string | null; cancelled: boolean }[];
  issues: { severity: "critical" | "warning"; message: string; suggestion: string | null }[];
  travel: { direction: "in" | "out"; other: string; minutes: number | null; text: string | null; leaveBy: string | null }[];
}

const FIELDS = ["executiveId", "id", "title", "venueId", "officialStart", "officialEnd"];

/**
 * Shows, while the form is filled in, the other programmes that day, travel to and from this programme
 * and any clash. Nothing is changed automatically. When there is a serious clash, saving needs
 * "Save anyway" and a reason (the server checks this again).
 */
export function SlotCheck() {
  const ref = useRef<HTMLDivElement>(null);
  const { state } = useFormCtx();
  const t = useT();
  const f = t.programmeForm;
  const locale = useLocale();
  const [result, setResult] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const run = () => {
      const fd = new FormData(form);
      const params = new URLSearchParams();
      for (const k of FIELDS) {
        const v = fd.get(k);
        if (typeof v === "string" && v) params.set(k === "officialStart" ? "start" : k === "officialEnd" ? "end" : k, v);
      }
      if (!params.get("executiveId") || !params.get("start") || !params.get("end")) {
        setResult(null);
        return;
      }
      controller?.abort();
      controller = new AbortController();
      setLoading(true);
      fetch(`/api/programmes/check?${params}`, { signal: controller.signal, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: CheckResult | null) => setResult(data))
        .catch(() => {})
        .finally(() => setLoading(false));
    };
    const schedule = (e: Event) => {
      const name = (e.target as HTMLInputElement | null)?.name;
      if (name && !FIELDS.includes(name)) return;
      clearTimeout(timer);
      timer = setTimeout(run, 400);
    };
    form.addEventListener("input", schedule);
    form.addEventListener("change", schedule);
    run();
    return () => {
      clearTimeout(timer);
      controller?.abort();
      form.removeEventListener("input", schedule);
      form.removeEventListener("change", schedule);
    };
  }, []);

  const critical = result?.issues.some((i) => i.severity === "critical") ?? false;
  const askReason = critical || Boolean(state.fieldErrors?.conflictReason);

  return (
    <div ref={ref} aria-live="polite" className="space-y-3">
      {result && (
        <section aria-label={f.dayCheck} className="space-y-3 rounded-xl border border-line bg-canvas p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CalendarDays className="size-4 text-muted" aria-hidden="true" /> {longDay(new Date(`${result.dateKey}T00:00:00+05:30`), locale)}
            {loading && <span className="text-xs font-normal text-muted">{f.checking}</span>}
          </p>
          {result.others.length === 0 ? (
            <p className="text-sm text-muted">{f.dayFree}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {result.others.map((o, i) => (
                <li key={i} className={o.cancelled ? "text-muted line-through" : ""}>
                  <span className="font-semibold tabular-nums">{o.time}</span> {o.title}
                  {o.venue && <span className="text-muted"> · {o.venue}</span>}
                </li>
              ))}
            </ul>
          )}
          {result.travel.some((w) => w.text) && (
            <ul className="space-y-1 text-sm">
              {result.travel
                .filter((w) => w.text && w.minutes !== 0)
                .map((w, i) => (
                  <li key={i} className="flex gap-2">
                    <Car className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span>
                      {fmt(w.direction === "in" ? f.from : f.to, { title: w.other, text: w.text! })}
                      {w.leaveBy && (
                        <strong className="font-semibold">
                          {" "}
                          {w.direction === "in" ? fmt(f.leaveOther, { title: w.other, time: w.leaveBy }) : fmt(f.leaveThis, { time: w.leaveBy })}
                        </strong>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          )}
          <AlertBar
            open
            items={result.issues.map((i) => ({ critical: i.severity === "critical", title: i.message, detail: i.suggestion }))}
            clashes={(n) => (n === 1 ? t.calendar.oneConflict : fmt(t.calendar.conflicts, { count: n }))}
            checks={(n) => (n === 1 ? t.alerts.oneCheck : fmt(t.alerts.checks, { count: n }))}
          />
        </section>
      )}
      {askReason && (
        <div className="space-y-3 rounded-xl border border-brand-200 p-4">
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input type="checkbox" name="conflictAck" className="mt-0.5 size-4 accent-fill" />
            {f.saveAnyway}
          </label>
          <TextAreaField label={f.reason} name="conflictReason" hint={f.reasonHint} maxLength={300} />
        </div>
      )}
    </div>
  );
}
