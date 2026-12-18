"use client";

import { useId, useState } from "react";
import { SelectField } from "@/components/form";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { addFoundPlace } from "../venues/google-actions";
import { PlaceFinder, pressFind } from "../venues/place-finder";

/** A search box appears once the list is long enough to need one. */
export const VENUE_SEARCH_FROM = 6;

export interface VenueWords {
  label: string;
  choose: string;
  search: string;
  placeholder: string;
  none: string;
  one: string;
  many: string;
}

/**
 * The venue list with a search box above it: typing narrows the list (name and district), so a
 * PA with many venues finds one quickly on a phone. The chosen venue always stays in the list.
 * `google`: a place that is not in the list yet can be found on Google Maps, saved and chosen here.
 */
export function VenueField({
  venues: saved,
  defaultValue,
  onChange,
  text,
  google = false,
}: {
  venues: { value: string; label: string }[];
  defaultValue: string;
  onChange?: (id: string) => void;
  text: VenueWords;
  google?: boolean;
}) {
  const m = useT().maps;
  const searchId = useId();
  const [q, setQ] = useState("");
  const [value, setValue] = useState(defaultValue);
  // Places added here, until the page's own list has them too.
  const [added, setAdded] = useState<{ value: string; label: string }[]>([]);
  const venues = [...added.filter((a) => !saved.some((v) => v.value === a.value)), ...saved];
  const choose = (id: string) => (setValue(id), onChange?.(id));
  const needle = q.trim().toLowerCase();
  const matches = needle ? venues.filter((v) => v.label.toLowerCase().includes(needle)) : venues;
  const shown = needle && value && !matches.some((v) => v.value === value) ? [...venues.filter((v) => v.value === value), ...matches] : matches;

  const search =
    google || venues.length >= VENUE_SEARCH_FROM ? (
      <div>
        <label htmlFor={searchId} className="sr-only">
          {text.search}
        </label>
        <input
          id={searchId}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={pressFind}
          placeholder={text.placeholder}
          autoComplete="off"
          maxLength={120}
          className="block h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
        {/* Always mounted, so screen readers announce the first result too. */}
        <p className="mt-1 text-sm text-muted empty:hidden" role="status">
          {!needle ? "" : matches.length === 0 ? text.none : matches.length === 1 ? text.one : fmt(text.many, { count: matches.length })}
        </p>
        {google && (
          <PlaceFinder
            className="mt-2"
            text={q}
            onPick={async (place, session) => {
              const r = await addFoundPlace(place.id, place.name, session);
              if (!r.ok) return { ok: false, message: r.error };
              setAdded((list) => [r.venue, ...list.filter((v) => v.value !== r.venue.value)]);
              choose(r.venue.value);
              return { ok: true, message: fmt(r.isNew ? m.added : m.had, { name: r.venue.label }) };
            }}
          />
        )}
      </div>
    ) : null;

  return <SelectField label={text.label} name="venueId" value={value} onChange={(e) => choose(e.target.value)} placeholder={text.choose} options={shown} before={search} />;
}
