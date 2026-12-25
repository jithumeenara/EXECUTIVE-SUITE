"use client";

import { useState } from "react";
import { ActionForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import { submitEarlier } from "../../actions";

export interface EarlierCategory {
  id: string;
  name: string;
  period: string;
  from: string | null;
  to: string | null;
  all: string;
  year: string;
  within: string;
}

export interface EarlierData {
  fundId: string;
  /** The row's version, or 0 when nothing was saved yet. */
  version: number;
  span: number;
  mode: "none" | "total" | "byCategory";
  /** The period "this year" means for the fund: "2026-27", "2026-28"; "" = the whole term, not asked. */
  fy: string;
  totalAll: string;
  totalThisYear: string;
  unknownAll: string;
  unknownThisYear: string;
  categories: EarlierCategory[];
}

const MODES = ["none", "total", "byCategory"] as const;

/** Money spent before the app (fund-14, fund-15). Only the chosen way is shown, but every field
 *  stays in the form, so both ways are posted and kept. */
export function EarlierForm({ data }: { data: EarlierData }) {
  const t = useT();
  const f = t.fundSet;
  const [mode, setMode] = useState(data.mode);
  return (
    <ActionForm action={submitEarlier} submit={f.save} working={f.saving} className="form-card" keep>
      <input type="hidden" name="fundId" value={data.fundId} />
      <input type="hidden" name="version" value={data.version} />
      <input type="hidden" name="span" value={data.span} />
      <input type="hidden" name="mode" value={mode} />
      <p className="fs-warn">{f.earlierWarn}</p>

      <div className="chips" role="group" aria-label={f.earlierTitle} style={{ margin: 0, padding: 0 }}>
        {MODES.map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
            {f.modes[m]}
          </button>
        ))}
      </div>

      <div className="fs-part" hidden={mode !== "total"}>
        <Field label={f.totalAll} htmlFor="totalAll">
          <TextInput name="totalAll" inputMode="numeric" autoComplete="off" defaultValue={data.totalAll} />
        </Field>
        <div hidden={!data.fy}>
          <Field label={fmt(f.thisYear, { fy: data.fy })} htmlFor="totalThisYear">
            <TextInput name="totalThisYear" inputMode="numeric" autoComplete="off" defaultValue={data.totalThisYear} />
          </Field>
        </div>
      </div>

      <div className="fs-part" hidden={mode !== "byCategory"}>
        {data.categories.map((c) => (
          <div key={c.id} className="fs-cat">
            <input type="hidden" name="cat" value={c.id} />
            <h3>{c.name}</h3>
            <div className="two">
              <Field label={f.totalAll} htmlFor={`c-all-${c.id}`}>
                <TextInput name={`c-all-${c.id}`} inputMode="numeric" autoComplete="off" defaultValue={c.all} />
              </Field>
              <div hidden={!data.fy}>
                <Field label={fmt(f.thisYear, { fy: data.fy })} htmlFor={`c-year-${c.id}`}>
                  <TextInput name={`c-year-${c.id}`} inputMode="numeric" autoComplete="off" defaultValue={c.year} />
                </Field>
              </div>
            </div>
            {c.period === "dates" && c.from && c.to ? (
              <Field label={`${f.withinDates} ${dmy(c.from)} – ${dmy(c.to)}`} htmlFor={`c-within-${c.id}`}>
                <TextInput name={`c-within-${c.id}`} inputMode="numeric" autoComplete="off" defaultValue={c.within} />
              </Field>
            ) : null}
          </div>
        ))}
        <div className="fs-cat">
          <h3>{f.unknown}</h3>
          <div className="two">
            <Field label={f.totalAll} htmlFor="unknownAll">
              <TextInput name="unknownAll" inputMode="numeric" autoComplete="off" defaultValue={data.unknownAll} />
            </Field>
            <div hidden={!data.fy}>
          <Field label={fmt(f.thisYear, { fy: data.fy })} htmlFor="unknownThisYear">
                <TextInput name="unknownThisYear" inputMode="numeric" autoComplete="off" defaultValue={data.unknownThisYear} />
              </Field>
        </div>
          </div>
        </div>
      </div>

      <p className="fs-warn">{f.otherKept}</p>
    </ActionForm>
  );
}
