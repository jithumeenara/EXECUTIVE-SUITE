"use client";

import { useState } from "react";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { fyLabel, parseRupees, rupees, termLimitOf, type Fund } from "@/lib/fund-sums";
import { submitFund, toggleFund } from "./actions";

export interface FundFormData {
  id: string;
  version: number;
  name: string;
  /** Financial year → amount in "40,00,000" form. */
  years: Record<number, string>;
  termLimit: string;
  carryForward: boolean;
  overTakesNext: boolean;
  opening: string;
  note: string;
}

/** The fund form (fund-13): one amount for each financial year of the term, the term total with
 *  the worked-out line under it, two switches, the opening balance and a note. */
export function FundForm({ fund, years, term, post }: { fund?: FundFormData; years: number[]; term: { from: string; to: string }; post: "MLA" | "LS" | "RS" }) {
  const t = useT();
  const f = t.fundSet;
  const [typed, setTyped] = useState<Record<number, string>>(() => fund?.years ?? {});
  const [limit, setLimit] = useState(fund?.termLimit ?? "");

  // The same worked-out sum as the server uses, recomputed as amounts are typed.
  const yearly: Record<number, number> = {};
  for (const y of years) {
    const p = parseRupees(typed[y] ?? "");
    if (p !== null) yearly[y] = p;
  }
  const model: Fund = { yearly, termLimit: limit.trim() ? parseRupees(limit) : null, carryForward: false, overTakesNext: false, opening: null };
  const worked = limit.trim() ? null : termLimitOf(model, term);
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

      <p className="fs-warn">{f.yearsHint}</p>
      {years.map((y) => (
        <Field key={y} label={fmt(f.yearAmount, { fy: fyLabel(y) })} htmlFor={`y${y}`}>
          <TextInput name={`y${y}`} inputMode="numeric" autoComplete="off" value={typed[y] ?? ""} onChange={(e) => setTyped((p) => ({ ...p, [y]: e.target.value }))} />
        </Field>
      ))}

      <Field label={f.termTotal} htmlFor="termLimit" hint={f.termTotalHint}>
        <TextInput name="termLimit" inputMode="numeric" autoComplete="off" value={limit} onChange={(e) => setLimit(e.target.value)} hint />
      </Field>
      {worked ? (
        <p className="fs-worked" aria-live="polite">
          {given > 0 && worked.amount !== null ? fmt(f.workedOutLine, { n: given, amount: rupees(worked.amount) }) : null}
          {given > 0 && worked.amount !== null && worked.missingYears.length > 0 ? " " : null}
          {worked.missingYears.length > 0 ? fmt(f.workedOutMissing, { n: worked.missingYears.length }) : null}
        </p>
      ) : null}

      <Field label={f.opening} htmlFor="opening" hint={f.openingHint}>
        <TextInput name="opening" inputMode="numeric" autoComplete="off" defaultValue={fund?.opening} hint />
      </Field>

      <label className="fs-check">
        <input type="checkbox" name="carryForward" value="1" defaultChecked={fund?.carryForward ?? post !== "MLA"} />
        <span>
          {f.carry}
          <small>{f.carryHint}</small>
        </span>
      </label>
      <label className="fs-check">
        <input type="checkbox" name="overTakesNext" value="1" defaultChecked={fund?.overTakesNext ?? false} />
        <span>{f.overTakes}</span>
      </label>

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
