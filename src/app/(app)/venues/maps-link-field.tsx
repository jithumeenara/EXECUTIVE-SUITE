"use client";

import { useId, useRef, useState, useTransition } from "react";
import { MapPin } from "lucide-react";
import { buttonClass, cn } from "@/components/ui";
import { findMapsCoordinates } from "./actions";

const SOURCE_LABEL = {
  coordinates: "Exact: the numbers pasted",
  place_pin: "Exact: the place's pin",
  query: "Exact: the point in the link",
  place_id: "Exact: found by Google from the place",
  place_search: "Found by Google from the place name",
  map_centre: "Approximate: centre of the map view",
} as const;

type Message =
  | { tone: "ok" | "warn"; text: string; badge: string; resolvedUrl: string | null }
  | { tone: "error"; text: string };

/**
 * Paste a Google Maps link (or the coordinates) and fill Latitude and Longitude (and an empty
 * venue name or address) from it. The link itself is not saved; the Map button on the venue opens the same point.
 */
export function MapsLinkField() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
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

  function fetchPosition() {
    if (pending) return; // one look-up at a time
    const form = input.current?.form;
    const link = input.current?.value ?? "";
    start(async () => {
      const r = await findMapsCoordinates(link);
      if (!r.ok) {
        const filledAddress = r.code === "API_KEY_MISSING" && fillIfEmpty(form, "address", r.place);
        setMessage({ tone: "error", text: filledAddress ? `${r.error} “${r.place}” was put in Address.` : r.error });
        return;
      }
      const set = (name: string, value: string) => {
        const el = form?.elements.namedItem(name);
        if (el instanceof HTMLInputElement) el.value = value;
      };
      set("latitude", r.lat);
      set("longitude", r.lng);
      const filledName = fillIfEmpty(form, "name", r.name);
      const filledAddress = fillIfEmpty(form, "address", r.address);
      const also = [filledName && "the name", filledAddress && "the address"].filter(Boolean).join(" and ");
      setMessage({
        tone: r.note || r.confidence !== "high" ? "warn" : "ok",
        badge: SOURCE_LABEL[r.source],
        resolvedUrl: r.resolvedUrl,
        text: `Found ${r.lat}, ${r.lng}${also ? ` and filled ${also}` : ""}. ${r.note ?? "Check the numbers below, then save."}`,
      });
    });
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink-soft">
        Google Maps link or coordinates
      </label>
      <div className="flex gap-2">
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Paste a Google Maps link, or 8.7379, 76.7163"
          aria-describedby={`${id}-msg`}
          onKeyDown={(e) => {
            // Enter fetches instead of submitting the whole venue form.
            if (e.key === "Enter") {
              e.preventDefault();
              fetchPosition();
            }
          }}
          className="block h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
        <button type="button" onClick={fetchPosition} disabled={pending} aria-busy={pending} className={buttonClass("secondary", "md", "shrink-0")}>
          <MapPin className="size-4" aria-hidden="true" />
          {pending ? "Finding…" : "Fetch"}
        </button>
      </div>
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
          className={cn(
            message?.tone === "error" ? "font-medium text-brand-700" : message?.tone === "warn" ? "font-medium text-warning-600" : message ? "text-success-600" : "text-muted",
          )}
        >
          {message?.text ?? "Fills latitude and longitude. A dropped pin's link, or the numbers Google Maps shows for it, work best (free, no key needed)."}
        </p>
        {message && message.tone !== "error" && message.resolvedUrl && (
          <p className="truncate text-muted">
            Link opened:{" "}
            <a href={message.resolvedUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
              {message.resolvedUrl}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
