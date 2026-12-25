"use client";

import { useState } from "react";
import { markDelhiDays } from "@/app/(tabs)/where-actions";
import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Parliament } from "@/components/where-now";
import { useT } from "@/i18n/client";

/**
 * A Parliament day: added by hand, a whole session at once, and taken away one by one. The member
 * is in Delhi that day. Not shown for a member of the assembly.
 */
export function DelhiDay({ date, mark }: { date: string; mark: "hand" | null }) {
  const t = useT();
  const w = t.where;
  const [open, setOpen] = useState(false);
  if (mark)
    return (
      <div className="delhi-day">
        <Parliament />
        <span>{w.delhiDay}</span>
        <AskForm action={markDelhiDays} ask={t.ask.remove} about={w.delhiDay} values={{ from: date, until: date, on: "0" }} label={w.delhiRemove} className="icon-btn is-remove press">
          <Icon name="remove" />
        </AskForm>
      </div>
    );
  return (
    <>
      <button type="button" className="delhi-add press" onClick={() => setOpen(true)}>
        <Parliament />
        {w.delhiMark}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.delhiMark}>
        <h2 className="sheet-title">{w.delhiMark}</h2>
        <ActionForm action={markDelhiDays} submit={w.delhiSave} working={w.saving} keep>
          <div className="two">
            <Field label={w.from} htmlFor="from">
              <TextInput name="from" type="date" defaultValue={date} required />
            </Field>
            <Field label={w.until} htmlFor="until">
              <TextInput name="until" type="date" defaultValue={date} required />
            </Field>
          </div>
          <label className="fs-check">
            <input type="checkbox" name="weekdays" value="1" defaultChecked />
            <span>{w.weekdays}</span>
          </label>
        </ActionForm>
      </Sheet>
    </>
  );
}
