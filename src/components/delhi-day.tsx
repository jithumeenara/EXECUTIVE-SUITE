"use client";

import { useState } from "react";
import { markDelhiDays } from "@/app/(tabs)/where-actions";
import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Parliament } from "@/components/where-now";
import { useT } from "@/i18n/client";

/**
 * The day's Delhi mark. By a programme's place it stands by itself; a day without one is marked by
 * hand, and several days at once for a Parliament session. Not shown for a member of the assembly.
 */
export function DelhiDay({ date, mark }: { date: string; mark: "hand" | "place" | null }) {
  const t = useT();
  const w = t.where;
  const [open, setOpen] = useState(false);
  if (mark)
    return (
      <div className="delhi-day">
        <Parliament />
        <span>{w.delhiDay}</span>
        {mark === "hand" ? (
          <AskForm action={markDelhiDays} ask={t.ask.remove} about={w.delhiDay} values={{ from: date, until: date, on: "0" }} label={w.delhiRemove} className="icon-btn is-remove press">
            <Icon name="remove" />
          </AskForm>
        ) : null}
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
        <ActionForm action={markDelhiDays} submit={w.delhiSave} working={w.saving}>
          <div className="two">
            <Field label={w.from} htmlFor="from">
              <TextInput name="from" type="date" defaultValue={date} required />
            </Field>
            <Field label={w.until} htmlFor="until">
              <TextInput name="until" type="date" defaultValue={date} required />
            </Field>
          </div>
        </ActionForm>
      </Sheet>
    </>
  );
}
