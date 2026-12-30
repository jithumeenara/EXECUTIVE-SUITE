"use client";

import { startTransition, useActionState, useState } from "react";
import { shareHere } from "@/app/(full)/programmes/car-actions";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";

/** "Send where we are now": asks the phone once, at the tap. Everybody sees about how far it still is; the place itself is kept sealed. */
export function HereNow({ programmeId }: { programmeId: string }) {
  const t = useT();
  const w = t.pause;
  const [state, run, pending] = useActionState(shareHere, null);
  const [asks, setAsks] = useState<"finding" | "none" | null>(null);
  const busy = pending || asks === "finding";
  const send = () => {
    if (!("geolocation" in navigator)) return setAsks("none");
    setAsks("finding");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const form = new FormData();
        for (const [k, v] of Object.entries({ programmeId, lat: coords.latitude.toFixed(6), lng: coords.longitude.toFixed(6), exact: String(Math.round(coords.accuracy)) })) form.set(k, v);
        setAsks(null);
        startTransition(() => run(form));
      },
      () => setAsks("none"),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };
  const said = asks === "none" ? { ok: false, text: w.hereNo } : asks === null && !pending && state?.say ? { ok: state.ok, text: t.refusals[state.say] } : null;
  return (
    <div className="here-now">
      <button type="button" className="btn-big btn-sec" onClick={send} disabled={busy} aria-busy={busy || undefined}>
        <span className="here-dot" data-state={busy ? "finding" : said?.ok ? "sent" : "rest"} aria-hidden="true">
          <Icon key={said?.ok ? "sent" : "here"} name={said?.ok ? "check" : "here"} />
        </span>
        {busy ? w.hereFinding : w.here}
      </button>
      <p role="status" className={said ? (said.ok ? "note" : "note is-bad") : "note"}>{said ? said.text : w.hereTg}</p>
    </div>
  );
}
