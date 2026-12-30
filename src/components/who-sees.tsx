"use client";

import { startTransition, useState } from "react";
import { saveWhoSees } from "@/app/(full)/programmes/viewer-actions";
import { ActionForm } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import type { ActionState } from "@/lib/action-result";
import type { ViewersView } from "@/server/private";

/** A private programme: who sees it whole. A tap opens the list for whoever may change it. */
export function WhoSees({ programmeId, data }: { programmeId: string; data: ViewersView }) {
  const t = useT();
  const w = t.whoSees;
  const [open, setOpen] = useState(false);
  const names = data.chosen.map((x) => x.name).join(", ");
  const row = (
    <>
      <Icon name="lock" />
      <span>
        <small>{w.title}</small>
        <b>{names ? `${t.me.executive}, ${names}` : w.memberOnly}</b>
      </span>
    </>
  );
  if (!data.mine) return <div className="who-sees">{row}</div>;
  return (
    <>
      <button type="button" className="who-sees press" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {row}
        <Icon name="edit" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.title}>
        <h2 className="sheet-title">{w.title}</h2>
        {open ? <Pick programmeId={programmeId} data={data} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </>
  );
}

/** As it was when the sheet opened. */
function Pick({ programmeId, data, onDone }: { programmeId: string; data: ViewersView; onDone: () => void }) {
  const t = useT();
  const w = t.whoSees;
  const [d] = useState(data);
  const send = async (prev: ActionState, form: FormData) => {
    const r = await saveWhoSees(prev, form);
    if (r.ok) startTransition(onDone);
    return r;
  };
  return (
    <ActionForm action={send} submit={t.trip.ok} working={t.trip.saving} keep className="trip-form">
      <input type="hidden" name="programmeId" value={programmeId} />
      <input type="hidden" name="was" value={d.chosen.map((x) => x.key).join()} />
      <p className="note">{w.hint}</p>
      <fieldset className="kind-chips trip-chips">
        <legend className="sr-only">{w.title}</legend>
        {d.choices.map((p) => (
          <label key={p.key} className="kind-chip">
            <input type="checkbox" name="who" value={p.key} defaultChecked={d.chosen.some((x) => x.key === p.key)} />
            {p.name}
          </label>
        ))}
      </fieldset>
    </ActionForm>
  );
}
