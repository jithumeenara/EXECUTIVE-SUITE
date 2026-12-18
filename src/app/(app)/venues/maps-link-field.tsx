"use client";

import { useId, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { buttonClass, cn } from "@/components/ui";
import { useOneAtATime } from "@/components/use-one-at-a-time";
import { coordsFromPlainText } from "@/lib/maps-link";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { findMapsCoordinates } from "./actions";
import { placePosition } from "./google-actions";
import { PlaceFinder, pressFind } from "./place-finder";


type Message =
  | { tone: "ok" | "warn"; text: string; badge: string; resolvedUrl: string | null }
  | { tone: "error"; text: string };

/** A name ("Town Hall Vadakara"), not a link or coordinates. */
const isName = (text: string) => text.trim() !== "" && !/https?:\/\/|^\s*[\w.-]+\.[a-z]{2,}\//i.test(text) && !coordsFromPlainText(text);

/**
 * Paste a Google Maps link (or the coordinates) and fill Latitude and Longitude (and an empty
 * venue name or address) from it. The link itself is not saved; the Map button on the venue opens the same point.
 * With a Google key (`google`) a place's name can be typed instead and chosen from a list.
 */
export function MapsLinkField({ google }: { google: boolean }) {
  const dict = useT();
  const m = dict.maps;
  const v = dict.venues.link;
  const [text, setText] = useState("");
  const named = google && isName(text);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useOneAtATime();
  const [message, setMessage] = useState<Message | null>(null);

  function fillIfEmpty(form: HTMLFormElement | null | undefined, name: string, value: string | null): boolean {
    if (!value) return false;
    const el = form?.elements.namedItem(name);
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && !el.value.trim()) {
      el.value = value;
      return true;
    }
    return false;
  }

  /**
   * Country, state and district from Google. On a fresh form (state and district empty) all three are
   * set, so a place abroad replaces the "India" filled in first; otherwise only empty fields are filled.
   * The place id goes with the position it came with (none for plain coordinates).
   */
  function fillRegion(form: HTMLFormElement | null | undefined, r: { country: string | null; state: string | null; district: string | null; placeId: string | null }) {
    const field = (name: string) => {
      const el = form?.elements.namedItem(name);
      return el instanceof HTMLInputElement ? el : null;
    };
    const id = field("placeId");
    if (id) id.value = r.placeId ?? "";
    const fresh = !field("state")?.value.trim() && !field("district")?.value.trim();
    for (const [name, value] of [["country", r.country], ["state", r.state], ["district", r.district]] as const) {
      const el = field(name);
      if (el && value && (fresh || !el.value.trim())) el.value = value;
    }
  }

  function fetchPosition() {
    const form = input.current?.form;
    const link = input.current?.value ?? "";
    start(async () => {
      const r = await findMapsCoordinates(link);
      if (!r.ok) {
        const filledAddress = r.code === "API_KEY_MISSING" && fillIfEmpty(form, "address", r.place);
        setMessage({ tone: "error", text: filledAddress ? fmt(v.placedInAddress, { error: r.error, place: r.place ?? "" }) : r.error });
        return;
      }
      const set = (name: string, value: string) => {
        const el = form?.elements.namedItem(name);
        if (el instanceof HTMLInputElement) el.value = value;
      };
      set("latitude", r.lat);
      set("longitude", r.lng);
      fillRegion(form, r);
      const filledName = fillIfEmpty(form, "name", r.name);
      const filledAddress = fillIfEmpty(form, "address", r.address);
      const what = [filledName ? v.theName : "", filledAddress ? v.theAddress : ""].filter(Boolean);
      const head = what.length ? fmt(v.foundAlso, { lat: r.lat, lng: r.lng, what: what.length === 2 ? fmt(v.and, { a: what[0], b: what[1] }) : what[0] }) : fmt(v.found, { lat: r.lat, lng: r.lng });
      setMessage({
        tone: r.note || r.confidence !== "high" ? "warn" : "ok",
        badge: v[r.source],
        resolvedUrl: r.resolvedUrl,
        text: `${head} ${r.note ?? v.check}`,
      });
    });
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink-soft">
        {google ? v.labelGoogle : v.labelPlain}
      </label>
      <div className="flex gap-2">
        <input
          ref={input}
          id={id}
          type="text"
          inputMode={google ? "text" : "url"}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={google ? v.placeholderGoogle : v.placeholderPlain}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${id}-msg`}
          onKeyDown={(e) => {
            // Enter fetches instead of submitting the whole venue form.
            if (named) pressFind(e);
            else if (e.key === "Enter") {
              e.preventDefault();
              fetchPosition();
            }
          }}
          className="block h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
        {!named && (
          <button type="button" onClick={fetchPosition} disabled={pending} aria-busy={pending} className={buttonClass("secondary", "md", "shrink-0")}>
            <MapPin className="size-4" aria-hidden="true" />
            {pending ? v.finding : v.fetch}
          </button>
        )}
      </div>
      {named && (
        <PlaceFinder
          text={text}
          onPick={async (place, session) => {
            const r = await placePosition(place.id, session);
            if (!r.ok) return { ok: false, message: r.error };
            const form = input.current?.form;
            fillRegion(form, r);
            for (const [name, value] of [["latitude", r.lat], ["longitude", r.lng]]) {
              const el = form?.elements.namedItem(name);
              if (el instanceof HTMLInputElement) el.value = value;
            }
            fillIfEmpty(form, "name", place.name);
            fillIfEmpty(form, "address", r.address);
            setMessage(null);
            return { ok: true, message: m.filled };
          }}
        />
      )}
      <div id={`${id}-msg`} role="status" className="space-y-1 text-xs">
        {message && message.tone !== "error" && (
          <span
            className={cn(
              "inline-block rounded-full px-2 py-0.5 font-semibold",
              message.tone === "ok" ? "bg-success-50 text-success-600" : "bg-warning-50 text-warning-600",
            )}
          >
            {message.badge}
          </span>
        )}
        <p
          hidden={named}
          className={cn(
            message?.tone === "error" ? "font-medium text-brand-700" : message?.tone === "warn" ? "font-medium text-warning-600" : message ? "text-success-600" : "text-muted",
          )}
        >
          {message?.text ?? v.hint}
        </p>
        {message && message.tone !== "error" && message.resolvedUrl && (
          <p className="truncate text-muted">
            {v.linkOpened}{" "}
            <a href={message.resolvedUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
              {message.resolvedUrl}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
