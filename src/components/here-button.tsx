"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { withPosition } from "@/lib/maps-link";

/** A position less exact than this (a computer without GPS, a phone indoors) is not taken. */
const EXACT_M = 200;
type State = { say: "found"; m: number } | { say: "finding" | "denied" | "unsure" | "failed" } | null;

/**
 * "Use where I am now": asks the phone for its position once and writes it into the place field,
 * after the name typed there. Nothing is sent or stored until the person saves the form.
 */
export function HereButton({ field }: { field: string }) {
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
      <button type="button" className="here-btn press" onClick={find} disabled={finding} aria-busy={finding || undefined}>
        <Icon name="map" /> {finding ? w.finding : w.button}
      </button>
      <small className={`field-hint ${state && state.say !== "found" && !finding ? "is-bad" : ""}`} role="status">
        {!state || finding ? null : state.say === "found" ? fmt(w.found, { m: state.m }) : w[state.say as "denied" | "unsure" | "failed"]}
      </small>
    </>
  );
}
