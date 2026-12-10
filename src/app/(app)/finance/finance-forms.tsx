"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY } from "@/lib/labels";
import { saveAdvance, saveExpense } from "./actions";

type Opt = { value: string; label: string }[];

export function AdvanceForm({ values, executives }: { values: { id?: string; executiveId: string; amount: string; receivedOn: string; source: string; note: string }; executives: Opt }) {
  return (
    <ActionForm action={saveAdvance}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {executives.length > 1 ? (
        <SelectField label="Executive" name="executiveId" defaultValue={values.executiveId} options={executives} />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Amount (₹)" name="amountPaise" inputMode="decimal" required defaultValue={values.amount} placeholder="e.g. 25000" />
        <TextField label="Received on" name="receivedOn" type="date" required defaultValue={values.receivedOn} />
      </div>
      <TextField label="Source" name="source" defaultValue={values.source} placeholder="e.g. Office cash, bank transfer" />
      <TextAreaField label="Note" name="note" defaultValue={values.note} />
      <FormActions>
        <Link href="/finance" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save advance" : "Record advance"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

export function ExpenseForm({
  values,
  executives,
  programmes,
}: {
  values: { id?: string; executiveId: string; amount: string; spentOn: string; category: string; description: string; paidTo: string; programmeId: string };
  executives: Opt;
  programmes: Opt;
}) {
  return (
    <ActionForm action={saveExpense}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {executives.length > 1 ? (
        <SelectField label="Executive" name="executiveId" defaultValue={values.executiveId} options={executives} />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <TextField label="Description" name="description" required defaultValue={values.description} placeholder="e.g. Taxi to airport" />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Amount (₹)" name="amountPaise" inputMode="decimal" required defaultValue={values.amount} />
        <TextField label="Date" name="spentOn" type="date" required defaultValue={values.spentOn} />
        <SelectField label="Category" name="category" defaultValue={values.category} options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: EXPENSE_CATEGORY[c] }))} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Paid to" name="paidTo" defaultValue={values.paidTo} />
        <SelectField label="Related programme" name="programmeId" defaultValue={values.programmeId} placeholder="None" options={programmes} />
      </div>
      <FormActions>
        <Link href="/finance" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save expense" : "Record expense"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
