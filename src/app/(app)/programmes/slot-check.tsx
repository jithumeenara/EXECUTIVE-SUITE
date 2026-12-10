"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CalendarDays, Car, CircleAlert } from "lucide-react";
import { TextAreaField, useFormCtx } from "@/components/form";

interface CheckResult {
  dateKey: string;
  others: { title: string; time: string; venue: string | null; cancelled: boolean }[];
  issues: { severity: "critical" | "warning"; message: string; suggestion: string | null }[];
  travel: { direction: "in" | "out"; other: string; minutes: number | null; text: string | null; leaveBy: string | null }[];
}

const FIELDS = ["executiveId", "id", "title", "venueId", "officialStart", "officialEnd"];

function dayLabel(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * Shows, while the form is filled in, the other programmes that day, travel to and from this programme
 * and any clash. Nothing is changed automatically. When there is a serious clash, saving needs
 * "Save anyway" and a reason (the server checks this again).
 */
export function SlotCheck() {
  const ref = useRef<HTMLDivElement>(null);
  const { state } = useFormCtx();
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
        <section aria-label="Check for this day" className="space-y-3 rounded-xl border border-line bg-canvas p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CalendarDays className="size-4 text-muted" aria-hidden="true" /> {dayLabel(result.dateKey)}
            {loading && <span className="text-xs font-normal text-muted">checking…</span>}
          </p>
          {result.others.length === 0 ? (
            <p className="text-sm text-muted">No other programmes that day.</p>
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
          {result.travel.some((t) => t.text) && (
            <ul className="space-y-1 text-sm">
              {result.travel
                .filter((t) => t.text && t.minutes !== 0)
                .map((t, i) => (
                  <li key={i} className="flex gap-2">
                    <Car className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span>
                      {t.direction === "in" ? `From “${t.other}”: ` : `To “${t.other}”: `}
                      {t.text}.
                      {t.leaveBy && (
                        <strong className="font-semibold">
                          {" "}
                          {t.direction === "in" ? `Leave “${t.other}” by ${t.leaveBy}.` : `Leave this programme by ${t.leaveBy}.`}
                        </strong>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          )}
          {result.issues.length > 0 && (
            <ul className="space-y-2">
              {result.issues.map((i, k) => (
                <li key={k} className={`flex gap-2 rounded-lg p-2 text-sm ${i.severity === "critical" ? "bg-brand-50 text-brand-700" : "bg-warning-50 text-warning-600"}`}>
                  {i.severity === "critical" ? <CircleAlert className="mt-0.5 size-4 shrink-0" aria-label="Conflict" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-label="Warning" />}
                  <span>
                    {i.message}
                    {i.suggestion && <span className="block font-semibold">{i.suggestion}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {askReason && (
        <div className="space-y-3 rounded-xl border border-brand-200 p-4">
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input type="checkbox" name="conflictAck" className="mt-0.5 size-4 accent-brand-600" />
            Save anyway: the time is fixed by the organisers or the clash is intended.
          </label>
          <TextAreaField label="Reason" name="conflictReason" hint="Kept in the audit log, e.g. “Organisers cannot move it; executive will leave early.”" maxLength={300} />
        </div>
      )}
    </div>
  );
}
