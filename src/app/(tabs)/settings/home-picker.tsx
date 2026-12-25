"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { HOME_VIEWS, type HomeView } from "@/lib/home-view";
import { saveHomeView } from "./actions";

const ICON = { dashboard: "chart", today: "today" } as const;

/** What the app opens with, for this login. Marked only after the server has kept it. */
export function HomePicker({ now }: { now: HomeView }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const choose = (view: HomeView) =>
    start(async () => {
      const ok = await saveHomeView(view).catch(() => false);
      setFailed(!ok);
    });
  return (
    <>
      <div className="theme-pick is-two" role="group" aria-label={t.dash.openWith} aria-busy={busy}>
        {HOME_VIEWS.map((k) => (
          <button key={k} type="button" className="press" aria-pressed={now === k} disabled={busy} onClick={() => k !== now && choose(k)}>
            <Icon name={ICON[k]} />
            {t.dash.views[k]}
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
