"use client";

import { useState } from "react";
import { ActionForm, Field, TextInput } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { useT } from "@/i18n/client";
import { submitWork } from "./actions";
import { FromTodo, type TodoChoice } from "./from-todo";

type Option = { id: string; name: string };

export interface WorkFormValues {
  id: string;
  version: number;
  categoryId: string;
  name: string;
  sanctioned: string;
  place: string;
  fy: number;
  since: string;
  area: string;
  esakshi: string;
  followUpOn: string;
  responsibleId: string;
  note: string;
}

/**
 * Add or change a work (fund-03). A new work also takes the stage it is at now, with whom, and what
 * was spent so far (for a work already running); later changes of stage go through ഫയൽ നീങ്ങി.
 */
export function WorkForm({
  work,
  categories,
  stages,
  stageLists,
  officers,
  people,
  years,
  fy,
  categoryId,
  election,
  esakshi,
  todos = [],
}: {
  work?: WorkFormValues;
  categories: Option[];
  stages: Option[];
  /** Category id to its stage ids in order; without it every stage is offered. */
  stageLists?: Record<string, string[]>;
  officers: Option[];
  people: Option[];
  years: { fy: number; label: string }[];
  fy: number;
  categoryId: string;
  election: boolean;
  esakshi: boolean;
  /** Promises a new work can be made from. */
  todos?: TodoChoice[];
}) {
  const t = useT();
  const w = t.work;
  const [cat, setCat] = useState(work?.categoryId ?? categoryId);
  const [name, setName] = useState(work?.name ?? "");
  const [stage, setStage] = useState(stages[0]?.id ?? "");
  const ids = stageLists?.[cat];
  const choices = ids ? ids.flatMap((id) => stages.find((s) => s.id === id) ?? []) : stages;
  // Keeps the chosen stage while the category still has it, else the first one of the category.
  const shown = choices.some((s) => s.id === stage) ? stage : (choices[0]?.id ?? "");
  return (
    <ActionForm action={submitWork} submit={work ? w.save : w.addIt} working={w.saving} keep className="form-card">
      {work ? (
        <>
          <input type="hidden" name="id" value={work.id} />
          <input type="hidden" name="version" value={work.version} />
          <input type="hidden" name="placeWas" value={work.place} />
        </>
      ) : null}
      {election && !work ? <p className="fund-warn">{w.electionWarn}</p> : null}
      {work ? null : <FromTodo choices={todos} onPick={(text) => setName(text.slice(0, 200))} />}
      <Field label={w.category} htmlFor="categoryId">
        <select id="categoryId" name="categoryId" value={cat} onChange={(e) => setCat(e.target.value)} required>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={w.name} htmlFor="name">
        <TextInput name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="off" required />
      </Field>
      <Field label={w.amountRupees} htmlFor="sanctioned">
        <TextInput name="sanctioned" defaultValue={work?.sanctioned} inputMode="numeric" maxLength={20} autoComplete="off" required />
      </Field>
      {work ? null : (
        <Field label={w.spentEarlier} htmlFor="spent">
          <TextInput name="spent" inputMode="numeric" maxLength={20} autoComplete="off" />
        </Field>
      )}
      <Field label={w.place} htmlFor="place">
        <HereButton field="place">
          <TextInput name="place" defaultValue={work?.place} placeholder={w.placeHint} maxLength={500} autoComplete="off" />
        </HereButton>
      </Field>
      {work ? null : (
        <>
          <Field label={w.stageNow} htmlFor="stageId">
            <select id="stageId" name="stageId" value={shown} onChange={(e) => setStage(e.target.value)}>
              {choices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={w.withWhom} htmlFor="officerId">
            <select id="officerId" name="officerId" defaultValue="">
              <option value="">{w.nobody}</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      <Field label={w.fy} htmlFor="fy">
        <select id="fy" name="fy" defaultValue={String(work?.fy ?? fy)}>
          {years.map((y) => (
            <option key={y.fy} value={y.fy}>
              {y.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={w.since} htmlFor="since" hint={w.sinceHint}>
        <TextInput name="since" type="date" defaultValue={work?.since} hint />
      </Field>
      <Field label={w.areaLabel} htmlFor="area">
        <select id="area" name="area" defaultValue={work?.area || "none"}>
          <option value="none">{w.areas.none}</option>
          <option value="sc">{w.areas.sc}</option>
          <option value="st">{w.areas.st}</option>
        </select>
      </Field>
      {esakshi || work?.esakshi ? (
        <Field label={w.esakshi} htmlFor="esakshi">
          <TextInput name="esakshi" defaultValue={work?.esakshi} maxLength={40} autoComplete="off" />
        </Field>
      ) : null}
      <Field label={w.followUp} htmlFor="followUpOn">
        <TextInput name="followUpOn" type="date" defaultValue={work?.followUpOn} />
      </Field>
      <Field label={w.responsible} htmlFor="responsibleId">
        <select id="responsibleId" name="responsibleId" defaultValue={work?.responsibleId ?? ""}>
          <option value="">{w.nobodyChosen}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={w.note} htmlFor="note">
        <textarea id="note" name="note" className="input" rows={3} maxLength={1000} defaultValue={work?.note} />
      </Field>
    </ActionForm>
  );
}
