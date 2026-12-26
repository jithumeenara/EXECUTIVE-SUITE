"use client";

import { useId, useState } from "react";
import { Field, TextInput, useInvalid } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";

export interface OfficerChoice {
  id: string;
  name: string;
}

/** The officers of a stage: tick one or more, or add a new one (name, designation, phone) here. */
export function OfficersField({ label, officers, chosen = [] }: { label: string; officers: OfficerChoice[]; chosen?: string[] }) {
  const t = useT();
  const w = t.fundSet;
  const uid = useId();
  const bad = useInvalid("officerId");
  const [find, setFind] = useState("");
  // The new ones' own keys, so that taking one off leaves the others' words alone.
  const [fresh, setFresh] = useState<number[]>([]);
  const first = [...officers].sort((a, b) => Number(chosen.includes(b.id)) - Number(chosen.includes(a.id)));
  const q = find.trim().toLocaleLowerCase();
  return (
    <fieldset className="field officers" aria-invalid={bad || undefined}>
      <legend>{label}</legend>
      <small className="field-hint">{officers.length ? t.work.officersHint : w.noOfficers}</small>
      <input type="hidden" name="officersShown" value="1" />
      {officers.length > 8 ? <input type="search" className="input" aria-label={t.work.todoFind} placeholder={t.work.todoFind} value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} /> : null}
      {officers.length ? (
        <div className="officers-list">
          {first.map((o) => (
            // Hidden by the search, not taken out: a tick stays and is sent.
            <label key={o.id} className="fs-check" hidden={!!q && !o.name.toLocaleLowerCase().includes(q)}>
              <input type="checkbox" name="officerId" value={o.id} defaultChecked={chosen.includes(o.id)} />
              <span>{o.name}</span>
            </label>
          ))}
        </div>
      ) : null}
      {fresh.map((k) => (
        <div key={k} className="officers-new">
          <button type="button" className="icon-btn is-remove press" aria-label={w.remove} title={w.remove} onClick={() => setFresh((all) => all.filter((x) => x !== k))}>
            <Icon name="remove" />
          </button>
          <Field label={w.officerName} htmlFor={`${uid}-n${k}`}>
            <TextInput id={`${uid}-n${k}`} name="newOfficerName" maxLength={120} autoComplete="off" autoFocus />
          </Field>
          <Field label={w.designation} htmlFor={`${uid}-d${k}`}>
            <TextInput id={`${uid}-d${k}`} name="newOfficerPost" maxLength={120} autoComplete="off" />
          </Field>
          <Field label={w.phone} htmlFor={`${uid}-p${k}`}>
            <TextInput id={`${uid}-p${k}`} name="newOfficerPhone" type="tel" inputMode="tel" maxLength={20} autoComplete="off" />
          </Field>
        </div>
      ))}
      {fresh.length < 5 ? (
        <button type="button" className="work-quiet press" onClick={() => setFresh((all) => [...all, (all.at(-1) ?? 0) + 1])}>
          {w.officerNew}
        </button>
      ) : null}
    </fieldset>
  );
}
