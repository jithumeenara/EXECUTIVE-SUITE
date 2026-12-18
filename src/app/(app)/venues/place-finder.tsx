"use client";

import { useState, type KeyboardEvent } from "react";
import { LoaderCircle, MapPin, Search } from "lucide-react";
import { buttonClass, cn } from "@/components/ui";
import { useOneAtATime } from "@/components/use-one-at-a-time";
import { useT } from "@/i18n/client";
import type { FoundPlace } from "@/server/maps-search";
import { findPlaces } from "./google-actions";

/** Enter in the box that holds the name asks Google (when the button is there) and never sends the form. */
export function pressFind(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  e.currentTarget.form?.querySelector<HTMLButtonElement>("[data-find-place]")?.click();
}

/**
 * "Find on Google Maps" for a name that was typed: one tap asks Google, one tap chooses a place.
 * Nothing is asked while typing. `onPick` does the rest and answers with what to say.
 */
export function PlaceFinder({ text, onPick, className }: { text: string; onPick: (place: FoundPlace, session: string) => Promise<{ ok: boolean; message: string }>; className?: string }) {
  const t = useT().maps;
  const [busy, start] = useOneAtATime();
  // The answer belongs to the text it was asked for: typing on hides it.
  const [found, setFound] = useState<{ text: string; session: string; places: FoundPlace[] } | null>(null);
  const [said, setSaid] = useState<{ text: string; ok: boolean; message: string } | null>(null);
  const asked = text.trim();
  const list = found?.text === asked ? found : null;
  const note = said?.text === asked ? said : null;

  const ask = () =>
    start(async () => {
      const session = crypto.randomUUID();
      const r = await findPlaces(asked, session).catch(() => null);
      setFound(r?.ok ? { text: asked, session, places: r.places } : null);
      setSaid(r?.ok ? null : { text: asked, ok: false, message: r?.error ?? t.busy });
    });
  const pick = (place: FoundPlace, session: string) =>
    start(async () => {
      const r = await onPick(place, session).catch(() => ({ ok: false, message: t.busy }));
      if (r.ok) setFound(null);
      setSaid({ text: asked, ...r });
    });

  return (
    <div className={cn("space-y-2", className)}>
      {asked.length >= 3 && !list && (
        <button type="button" data-find-place onClick={ask} disabled={busy} aria-busy={busy} className={buttonClass("secondary", "md", "w-full min-w-0")}>
          {busy ? <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Search className="size-4 shrink-0" aria-hidden="true" />}
          <span className="truncate">{busy ? t.finding : t.find}</span>
        </button>
      )}
      {list && (
        <div className="rounded-xl border border-line-strong">
          <ul className="divide-y divide-line" aria-label={t.choose}>
            {list.places.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => pick(p, list.session)}
                  className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors duration-150 ease-out hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-60"
                >
                  <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block break-words font-semibold">{p.name}</span>
                    {p.detail && <span className="block break-words text-xs text-muted">{p.detail}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {/* Google asks for its name beside its answers; it is not translated. */}
          <p translate="no" className="border-t border-line px-3 py-1.5 text-right text-xs text-muted">
            Google Maps
          </p>
        </div>
      )}
      <p role="status" className={cn("text-sm empty:hidden", note?.ok ? "font-medium text-success-600" : "font-medium text-brand-700")}>
        {note?.message ?? ""}
      </p>
    </div>
  );
}
