"use client";

import { useId, useRef, useState, useTransition } from "react";
import { MapPin } from "lucide-react";
import { buttonClass, cn } from "@/components/ui";
import { findMapsCoordinates } from "./actions";

/**
 * Paste a Google Maps link and fill Latitude and Longitude (and an empty venue name) from it.
 * The link itself is not saved; the Map button on the venue opens the same point.
 */
export function MapsLinkField() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);

  function fetchPosition() {
    const form = input.current?.form;
    const link = input.current?.value ?? "";
    start(async () => {
      const r = await findMapsCoordinates(link);
      if ("error" in r) {
        setMessage({ tone: "error", text: r.error });
        return;
      }
      const set = (name: string, value: string) => {
        const el = form?.elements.namedItem(name);
        if (el instanceof HTMLInputElement) el.value = value;
      };
      set("latitude", r.lat);
      set("longitude", r.lng);
      const nameField = form?.elements.namedItem("name");
      const filledName = r.name && nameField instanceof HTMLInputElement && !nameField.value.trim();
      if (filledName) nameField.value = r.name!;
      setMessage({
        tone: r.note ? "warn" : "ok",
        text: `Found ${r.lat}, ${r.lng}${filledName ? ` and the name “${r.name}”` : ""}. ${r.note ?? "Check the numbers below, then save."}`,
      });
    });
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink-soft">
        Google Maps link
      </label>
      <div className="flex gap-2">
        <input
          ref={input}
          id={id}
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="Paste a link from Google Maps → Share"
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
      <p
        id={`${id}-msg`}
        role="status"
        className={cn(
          "text-xs",
          message?.tone === "error" ? "font-medium text-brand-700" : message?.tone === "warn" ? "font-medium text-warning-600" : message ? "text-success-600" : "text-muted",
        )}
      >
        {message?.text ?? "Fills latitude and longitude. A pin dropped in Google Maps works best."}
      </p>
    </div>
  );
}
