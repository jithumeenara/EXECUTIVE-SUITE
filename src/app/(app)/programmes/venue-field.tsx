"use client";

import { useId, useState } from "react";
import { SelectField } from "@/components/form";

/** A search box appears once the list is long enough to need one. */
export const VENUE_SEARCH_FROM = 6;

/**
 * The venue list with a search box above it: typing narrows the list (name and district), so a
 * PA with many venues finds one quickly on a phone. The chosen venue always stays in the list.
 */
export function VenueField({ venues, defaultValue }: { venues: { value: string; label: string }[]; defaultValue: string }) {
  const searchId = useId();
  const [q, setQ] = useState("");
  const [value, setValue] = useState(defaultValue);
  const needle = q.trim().toLowerCase();
  const matches = needle ? venues.filter((v) => v.label.toLowerCase().includes(needle)) : venues;
  const shown = needle && value && !matches.some((v) => v.value === value) ? [...venues.filter((v) => v.value === value), ...matches] : matches;

  const search =
    venues.length >= VENUE_SEARCH_FROM ? (
      <div>
        <label htmlFor={searchId} className="sr-only">
          Search venues
        </label>
        <input
          id={searchId}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder="Search by name or district"
          autoComplete="off"
          maxLength={80}
          className="block h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
        {/* Always mounted, so screen readers announce the first result too. */}
        <p className="mt-1 text-sm text-muted empty:hidden" role="status">
          {!needle ? "" : matches.length === 0 ? "No venue matches. Add it below." : `${matches.length} ${matches.length === 1 ? "venue matches" : "venues match"}: choose it in the list below.`}
        </p>
      </div>
    ) : null;

  return <SelectField label="Venue" name="venueId" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Choose a venue" options={shown} before={search} />;
}
