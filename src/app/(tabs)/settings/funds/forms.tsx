"use client";

import { useState } from "react";
import { ActionForm, Field, QuickForm, TextInput, useInvalid } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { parseRupees, periodLabel, periodStarts, rupees, SPAN_YEARS, spanOf, termLimitOf, type Fund, type Span, type SpanYears } from "@/lib/fund-sums";
import { submitFund, toggleFund } from "./actions";

export interface FundFormData {
  id: string;
  version: number;
  name: string;
  span: Span;
  /** First year of a period → amount in "40,00,000" form. */
  years: Record<number, string>;
  termLimit: string;
  carryForward: boolean;
  overTakesNext: boolean;
  opening: string;
  note: string;
}

/** What one amount is for: the office chooses, nothing is chosen for it (DECISIONS 24). */
function SpanChoice({ value, onChange }: { value: SpanYears | null; onChange: (v: SpanYears) => void }) {
  const f = useT().fundSet;
  const bad = useInvalid("span");
  return (
    <fieldset className="kind-chips" aria-invalid={bad || undefined}>
      <legend>{f.span}</legend>
      {SPAN_YEARS.map((n) => (
        <label key={n} className="kind-chip">
          <input type="radio" name="span" value={n} checked={value === n} onChange={() => onChange(n)} />
          {f.spans[n]}
        </label>
      ))}
    </fieldset>
  );
}

/** The fund form (fund-13): what one amount is for, then one amount for each of those periods of the
 *  term (or one for all of it), the term total with the worked-out line under it, two switches, the
 *  opening balance and a note. */
export function FundForm({ fund, years, term, post }: { fund?: FundFormData; years: number[]; term: { from: string; to: string }; post: "MLA" | "LS" | "RS" }) {
  const t = useT();
  const f = t.fundSet;
  const [chosen, setChosen] = useState<SpanYears | null>(fund?.span.years ?? null);
  // What was typed for one length of time is not an amount for another: each keeps its own.
  const [byLength, setByLength] = useState<Partial<Record<SpanYears, Record<number, string>>>>(() => (fund ? { [fund.span.years]: fund.years } : {}));
  const typed = (chosen !== null && byLength[chosen]) || {};
  const setTyped = (y: number, v: string) => chosen !== null && setByLength((p) => ({ ...p, [chosen]: { ...p[chosen], [y]: v } }));
  const span = spanOf(chosen ?? 1, chosen === fund?.span.years ? (fund?.span.from ?? years[0]) : years[0]);
  const periods = chosen === null || chosen === 0 ? [] : periodStarts(span, years);
  const whole = chosen === 0;
  const [limit, setLimit] = useState(fund?.termLimit ?? "");

  // The same worked-out sum as the server uses, recomputed as amounts are typed.
  const yearly: Record<number, number> = {};
  for (const y of periods) {
    const p = parseRupees(typed[y] ?? "");
    if (p !== null) yearly[y] = p;
  }
  const model: Fund = { span, yearly, termLimit: limit.trim() ? parseRupees(limit) : null, carryForward: false, overTakesNext: false, opening: null };
  const worked = limit.trim() || chosen === null || whole ? null : termLimitOf(model, term);
  const given = Object.keys(yearly).length;
  const names = post === "MLA" ? [f.nameAds, f.nameSdf] : [f.nameMplads];

  return (
    <ActionForm action={submitFund} submit={f.save} working={f.saving} className="form-card" keep>
      {fund ? (
        <>
          <input type="hidden" name="id" value={fund.id} />
          <input type="hidden" name="version" value={fund.version} />
        </>
      ) : null}
      <Field label={f.fundName} htmlFor="name" hint={f.fundNameHint}>
        <TextInput name="name" defaultValue={fund?.name} maxLength={120} autoComplete="off" list="fund-names" required hint />
      </Field>
      <datalist id="fund-names">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <SpanChoice value={chosen} onChange={setChosen} />
      {fund && chosen !== fund.span.years ? <p className="fs-warn">{f.spanEarlier}</p> : null}

      {chosen === null ? null : <p className="fs-warn">{f.yearsHint}</p>}
      {periods.map((y) => (
        <Field key={`${chosen}-${y}`} label={fmt(f.yearAmount, { fy: periodLabel(span, y) })} htmlFor={`y${y}`}>
          <TextInput name={`y${y}`} inputMode="numeric" autoComplete="off" value={typed[y] ?? ""} onChange={(e) => setTyped(y, e.target.value)} />
        </Field>
      ))}

      {/* What a choice hides stays in the form, so nothing typed is lost by looking at another one. */}
      <div hidden={chosen === null} className="fs-part">
        <Field label={f.termTotal} htmlFor="termLimit" hint={whole ? f.termWholeHint : f.termTotalHint}>
          <TextInput name="termLimit" inputMode="numeric" autoComplete="off" value={limit} onChange={(e) => setLimit(e.target.value)} hint />
        </Field>
        {worked ? (
          <p className="fs-worked" aria-live="polite">
            {given > 0 && worked.amount !== null ? fmt(chosen === 1 ? f.workedOutLine : f.workedOutSpans, { n: given, amount: rupees(worked.amount) }) : null}
            {given > 0 && worked.amount !== null && worked.missingYears.length > 0 ? " " : null}
            {worked.missingYears.length > 0 ? fmt(chosen === 1 ? f.workedOutMissing : f.workedOutSpansMissing, { n: worked.missingYears.length }) : null}
          </p>
        ) : null}
      </div>

      <div hidden={chosen === null || whole} className="fs-part">
        <Field label={f.opening} htmlFor="opening" hint={f.openingHint}>
          {/* Left over from before another period: for a new length it is typed again, never carried over. */}
          <TextInput key={whole ? "whole" : chosen} name="opening" inputMode="numeric" autoComplete="off" defaultValue={whole || chosen === fund?.span.years ? fund?.opening : ""} hint />
        </Field>

        <label className="fs-check">
          <input type="checkbox" name="carryForward" value="1" defaultChecked={fund?.carryForward ?? post !== "MLA"} />
          <span>
            {chosen === 1 ? f.carry : f.carrySpans}
            <small>{f.carryHint}</small>
          </span>
        </label>
        <label className="fs-check">
          <input type="checkbox" name="overTakesNext" value="1" defaultChecked={fund?.overTakesNext ?? false} />
          <span>{chosen === 1 ? f.overTakes : f.overTakesSpans}</span>
        </label>
      </div>

      <Field label={f.note} htmlFor="note" hint={f.noteHint}>
        <textarea id="note" name="note" className="input" rows={3} maxLength={1000} defaultValue={fund?.note} style={{ minHeight: 80, padding: 12 }} />
      </Field>
    </ActionForm>
  );
}

export function FundSwitch({ id, active }: { id: string; active: boolean }) {
  const t = useT();
  return (
    <QuickForm action={toggleFund} values={{ id, on: active ? "0" : "1" }} className={`btn-big ${active ? "btn-sec" : "btn-pri"}`}>
      {active ? t.fundSet.switchOff : t.fundSet.switchOn}
    </QuickForm>
  );
}
