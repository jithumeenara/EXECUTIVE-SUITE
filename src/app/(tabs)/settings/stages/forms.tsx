"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, AskForm, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { STAGE_MARKS } from "@/lib/work-rules";
import { deleteStage, startStages, submitStage, toggleStage } from "./actions";

export function StageForm({ stage }: { stage?: { id: string; version: number; name: string; alertDays: number; mark: string; usual: boolean } }) {
  const t = useT();
  const f = t.fundSet;
  const [mark, setMark] = useState(stage?.mark ?? "");
  const [usual, setUsual] = useState(stage?.usual ?? true);
  return (
    <ActionForm action={submitStage} submit={stage ? f.save : f.stageNew} working={f.saving} className="form-card" keep>
      {stage ? (
        <>
          <input type="hidden" name="id" value={stage.id} />
          <input type="hidden" name="version" value={stage.version} />
        </>
      ) : null}
      <Field label={f.stageName} htmlFor="name">
        <TextInput name="name" defaultValue={stage?.name} maxLength={120} autoComplete="off" required />
      </Field>
      <Field label={f.alertDays} htmlFor="alertDays" hint={f.alertDaysHint}>
        <TextInput name="alertDays" inputMode="numeric" defaultValue={stage?.alertDays ?? 6} maxLength={3} autoComplete="off" required hint />
      </Field>
      <Field label={f.mark} htmlFor="mark">
        <select id="mark" name="mark" value={mark} onChange={(e) => setMark(e.target.value)}>
          <option value="">{f.markNone}</option>
          {STAGE_MARKS.map((m) => (
            <option key={m} value={m}>
              {f.marks[m]}
            </option>
          ))}
        </select>
      </Field>
      <label className="fs-check">
        <input type="checkbox" name="usual" value="1" checked={usual || !!mark} disabled={!!mark} onChange={(e) => setUsual(e.target.checked)} />
        <span>
          {f.stageUsual}
          <small>{f.stageUsualHint}</small>
        </span>
      </label>
    </ActionForm>
  );
}

export function StageSwitch({ id, active }: { id: string; active: boolean }) {
  const t = useT();
  return (
    <QuickForm action={toggleStage} values={{ id, on: active ? "0" : "1" }} className={`btn-big ${active ? "btn-sec" : "btn-pri"}`}>
      {active ? t.fundSet.switchOff : t.fundSet.switchOn}
    </QuickForm>
  );
}

export function StartNine() {
  const t = useT();
  return (
    <QuickForm action={startStages} values={{}} className="btn-big btn-pri">
      {t.fundSet.startNine}
    </QuickForm>
  );
}

export function RemoveStage({ id, version, about }: { id: string; version: number; about: string }) {
  const t = useT();
  return (
    <AskForm action={deleteStage} ask={t.ask.delete} about={about} values={{ id, version: String(version) }} className="prog-delete press">
      <Icon name="remove" /> {t.fundSet.stageRemove}
    </AskForm>
  );
}
