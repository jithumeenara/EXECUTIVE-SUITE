"use client";

import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { MapFold } from "@/components/map-fold";
import { cn } from "@/components/ui";
import { fmt } from "@/i18n";
import { useLocale, useT } from "@/i18n/client";
import { durationText } from "@/lib/issue-text";
import { mapsUrl } from "@/lib/labels";
import { LIVE_QUIET_MIN, away } from "@/lib/live-location";
import { haversineKm, type Point } from "@/lib/travel-estimate";
import type { LiveView } from "@/server/live-location";

const POLL_MS = 20_000;
/** The map on the page is loaded again only when the car has moved this far (km). */
const MOVED_KM = 0.2;

/** Keeps the address of an open map until the person has really moved. */
const settled = (before: (LiveView & { at?: Point })[], now: LiveView[]): (LiveView & { at?: Point })[] =>
  now.map((p) => {
    const old = before.find((b) => b.id === p.id);
    const from = old && (old.at ?? old);
    return old && from && haversineKm(from, p) < MOVED_KM ? { ...p, map: old.map, at: from } : p;
  });

/**
 * Where the people who share their live location on Telegram are now. Nothing is shown while nobody
 * does. `people` comes with the page; it is asked again every 20 seconds while the tab is visible.
 * When somebody starts or stops, the page itself refreshes (LiveRefresh).
 */
export function LivePosition({ executiveId, people, to }: { executiveId: string; people: LiveView[]; to: (Point & { name: string }) | null }) {
  const t = useT().live;
  const locale = useLocale();
  // An answer belongs to the page it was asked for: a page that comes newly from the server wins.
  const [asked, setAsked] = useState<{ page: LiveView[]; people: LiveView[] } | null>(null);
  const shown = asked?.page === people ? asked.people : people;
  const any = people.length > 0;
  useEffect(() => {
    if (!any) return;
    let stopped = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/live-location?exec=${executiveId}`, { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) return;
        const { people: now } = (await res.json()) as { people: LiveView[] };
        if (!stopped) setAsked((before) => ({ page: people, people: settled(before?.page === people ? before.people : people, now) }));
      } catch {
        // no connection: asked again next time
      }
    };
    const id = window.setInterval(ask, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [executiveId, people, any]);

  if (shown.length === 0) return null;
  return (
    <section aria-label={t.title} className="space-y-3 border-t border-line px-4 py-3.5 sm:px-5">
      {shown.map((p) => {
        const quiet = p.ago >= LIVE_QUIET_MIN;
        const left = to && away(p, to);
        return (
          <div key={p.id}>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className={cn("inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide", quiet ? "text-warning-600" : "text-success-600")}>
                <span className={cn("size-2 rounded-full", quiet ? "bg-warning-600" : "live-dot bg-success-600")} aria-hidden="true" />
                {t.title}
              </span>
              <span className="min-w-0 break-words font-semibold">{p.name}</span>
              {p.role !== "self" && <span className="text-muted">· {t[p.role]}</span>}
              <span className={quiet ? "font-semibold text-warning-600" : "text-muted"}>· {p.ago < 1 ? t.now : fmt(quiet ? t.quiet : t.ago, { time: durationText(p.ago, locale) })}</span>
            </p>
            {to && (
              <p className="mt-1 text-lg font-bold leading-snug">
                {left ? fmt(t.away, { km: left.km, time: durationText(left.minutes, locale), place: to.name }) : fmt(t.near, { place: to.name })}
              </p>
            )}
            <a href={mapsUrl(p)!} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
              <MapPin className="size-4" aria-hidden="true" /> {t.open}
            </a>
            <MapFold url={p.map} name={p.name} />
          </div>
        );
      })}
      <p className="text-xs text-muted">{t.source}</p>
    </section>
  );
}
