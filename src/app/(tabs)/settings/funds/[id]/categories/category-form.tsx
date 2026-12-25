"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import type { SpanYears } from "@/lib/fund-sums";
import { deleteCategory, submitCategory } from "../../actions";

export interface CategoryData {
  id: string;
  version: number;
  name: string;
  amount: string;
  period: "year" | "term" | "dates";
  from: string;
  to: string;
}

const PERIODS = ["year", "term", "dates"] as const;

/** Add or edit a category: name, optional amount, and the period the amount covers. */
export function CategoryForm({ fundId, span, category }: { fundId: string; /** What the fund's own amounts cover: "year" means the same here. */ span: SpanYears; category?: CategoryData }) {
  const t = useT();
  const f = t.fundSet;
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(category?.period ?? (span === 0 ? "term" : "year"));
  // With one amount for the whole term "each year" and "term" are the same: one of them is offered, and a
  // category stored as "each year" stays so, for the day the fund goes back to years.
  const hidden = span !== 0 ? null : category?.period === "year" ? "term" : "year";
  return (
    <ActionForm action={submitCategory} submit={category ? f.save : f.categoryNew} working={f.saving} className="form-card" keep>
      <input type="hidden" name="fundId" value={fundId} />
      {category ? (
        <>
          <input type="hidden" name="id" value={category.id} />
          <input type="hidden" name="version" value={category.version} />
        </>
      ) : null}
      <Field label={f.categoryName} htmlFor="name">
        <TextInput name="name" defaultValue={category?.name} maxLength={120} autoComplete="off" required />
      </Field>
      <Field label={f.categoryAmount} htmlFor="amount" hint={f.categoryAmountHint}>
        <TextInput name="amount" inputMode="numeric" autoComplete="off" defaultValue={category?.amount} hint />
      </Field>
      <Field label={f.period} htmlFor="period">
        <select id="period" name="period" value={period} onChange={(e) => setPeriod(PERIODS.find((p) => p === e.target.value) ?? "year")}>
          {PERIODS.filter((p) => p !== hidden).map((p) => (
            <option key={p} value={p}>
              {p === "year" && span !== 0 ? f.spans[span] : f.periods[p === "year" ? "term" : p]}
            </option>
          ))}
        </select>
      </Field>
      {period === "dates" ? (
        <div className="two">
          <Field label={f.from} htmlFor="from">
            <TextInput name="from" type="date" defaultValue={category?.from} />
          </Field>
          <Field label={f.to} htmlFor="to">
            <TextInput name="to" type="date" defaultValue={category?.to} />
          </Field>
        </div>
      ) : null}
    </ActionForm>
  );
}

export function RemoveCategory({ id, fundId }: { id: string; fundId: string }) {
  const t = useT();
  return (
    <AskForm action={deleteCategory} ask={t.ask.remove} values={{ id, fundId }} className="btn-big btn-sec btn-remove">
      <Icon name="remove" /> {t.fundSet.remove}
    </AskForm>
  );
}
