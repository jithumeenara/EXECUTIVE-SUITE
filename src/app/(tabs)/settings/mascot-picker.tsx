"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { saveMascot } from "./actions";

/** The mascot on the dashboard, on or off for this login. Marked only after the server has kept it. */
export function MascotPicker({ on, words }: { on: boolean; words: { set: string; on: string; off: string } }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const choose = (next: boolean) =>
    start(async () => {
      const ok = await saveMascot(next).catch(() => false);
      setFailed(!ok);
    });
  return (
    <>
      <div className="theme-pick is-two" role="group" aria-label={words.set} aria-busy={busy}>
        {[true, false].map((k) => (
          <button key={String(k)} type="button" className="press" aria-pressed={on === k} disabled={busy} onClick={() => k !== on && choose(k)}>
            <Icon name={k ? "eye" : "eyeOff"} />
            {k ? words.on : words.off}
          </button>
        ))}
      </div>
      {failed ? (
        <p className="form-answer is-error" role="alert">
          {t.refusals.failed}
        </p>
      ) : null}
    </>
  );
}
