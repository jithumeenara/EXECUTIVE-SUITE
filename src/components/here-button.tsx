"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { withPosition } from "@/lib/maps-link";

/** A position less exact than this (a computer without GPS, a phone indoors) is not taken. */
const EXACT_M = 200;
type State = { say: "found"; m: number } | { say: "finding" | "denied" | "unsure" | "failed" } | null;

/**
 * "Use where I am now", a round icon beside the place field (`children`): asks the phone for its position once and writes it into the place field,
 * after the name typed there. Nothing is sent or stored until the person saves the form.
 */
export function HereButton({ field, children }: { field: string; children: ReactNode }) {
  const w = useT().here;
  const [state, setState] = useState<State>(null);
  const finding = state?.say === "finding";
  const find = () => {
    if (!("geolocation" in navigator)) return setState({ say: "failed" });
    setState({ say: "finding" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (coords.accuracy > EXACT_M) return setState({ say: "unsure" });
        const input = document.getElementById(field);
        if (!(input instanceof HTMLInputElement)) return setState(null);
        input.value = withPosition(input.value, coords.latitude, coords.longitude);
        setState({ say: "found", m: Math.max(1, Math.round(coords.accuracy)) });
      },
      (e) => setState({ say: e.code === e.PERMISSION_DENIED ? "denied" : "failed" }),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };
  return (
    <>
      <div className="here-row">
        {children}
        <button type="button" className="here-icon press" aria-label={w.button} title={w.button} onClick={find} disabled={finding} aria-busy={finding || undefined} data-found={state?.say === "found" || undefined}>
          <Icon name="here" />
        </button>
      </div>
      <small className={`field-hint ${state && state.say !== "found" && !finding ? "is-bad" : ""}`} role="status">
        {!state ? null : finding ? w.finding : state.say === "found" ? fmt(w.found, { m: state.m }) : w[state.say as "denied" | "unsure" | "failed"]}
      </small>
    </>
  );
}
