"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, FormActions, QuickActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { DialogButton } from "@/components/dialog";
import { buttonClass } from "@/components/ui";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { EXPENSE_CATEGORIES, PAYMENT_MODES } from "@/lib/labels";
import { STAFF_MONEY_KINDS } from "@/lib/staff-money";
import { useT } from "@/i18n/client";
import { approveExpense, closeMonth, deleteFinanceEntry, deleteStaffMoney, rejectExpense, reopenMonth, saveAdvance, saveExpense, saveMyExpense, saveStaffMoney } from "./actions";

type Opt = { value: string; label: string }[];

const fileClass = "[&_input]:h-auto [&_input]:py-2 [&_input]:file:mr-3 [&_input]:file:rounded-md [&_input]:file:border-0 [&_input]:file:bg-brand-50 [&_input]:file:px-3 [&_input]:file:py-1.5 [&_input]:file:font-semibold [&_input]:file:text-brand-700";

function useModes() {
  const t = useT().money;
  return PAYMENT_MODES.map((m) => ({ value: m, label: t.mode[m] }));
}

/** The bill: one photo or PDF, checked for size here as on the server (5 MB). */
function BillField({ current }: { current?: { id: string; name: string } | null }) {
  const t = useT().money;
  const [tooBig, setTooBig] = useState(false);
  return (
    <div className="space-y-2">
      <TextField
        label={t.bill.label}
        name="receipt"
        type="file"
        accept={ATTACHMENT_ACCEPT}
        hint={current ? t.bill.replaceHint : t.bill.hint}
        className={fileClass}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          const big = Boolean(file && file.size > ATTACHMENT_MAX_BYTES);
          setTooBig(big);
          if (big) e.currentTarget.value = "";
        }}
      />
      {tooBig && (
        <p role="alert" className="text-sm font-medium text-brand-700">
          {t.bill.tooBig}
        </p>
      )}
      {current && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="min-w-0 break-all text-muted">{t.bill.current.replace("{name}", current.name)}</span>
          <a href={`/api/receipts/${current.id}`} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">
            {t.bill.view}
          </a>
          <label className="inline-flex min-h-[44px] items-center gap-2">
            <input type="checkbox" name="removeReceipt" value="1" className="size-4" /> {t.bill.remove}
          </label>
        </div>
      )}
    </div>
  );
}

function ExecutiveField({ executives, value, locked }: { executives: Opt; value: string; locked?: boolean }) {
  const t = useT().money;
  return executives.length > 1 && !locked ? <SelectField label={t.executive} name="executiveId" defaultValue={value} options={executives} /> : <input type="hidden" name="executiveId" value={value} />;
}

export function AdvanceForm({
  values,
  executives,
  backHref,
}: {
  values: { id?: string; executiveId: string; amount: string; receivedOn: string; mode: string; source: string; note: string };
  executives: Opt;
  backHref: string;
}) {
  const t = useT().money;
  const f = t.advanceForm;
  return (
    <ActionForm action={saveAdvance}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <ExecutiveField executives={executives} value={values.executiveId} locked={Boolean(values.id)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={f.amount} name="amountPaise" inputMode="decimal" required defaultValue={values.amount} placeholder={f.amountPlaceholder} />
        <TextField label={f.date} name="receivedOn" type="date" required defaultValue={values.receivedOn} />
      </div>
      <SelectField label={f.mode} name="mode" required defaultValue={values.mode} placeholder={t.mode.choose} options={useModes()} />
      <TextField label={f.source} name="source" defaultValue={values.source} placeholder={f.sourcePlaceholder} />
      <TextAreaField label={f.note} name="note" defaultValue={values.note} />
      <FormActions>
        <Link href={backHref} className={buttonClass("secondary")}>
          {useT().common.cancel}
        </Link>
        <SubmitButton>{values.id ? f.save : f.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

export function ExpenseForm({
  values,
  executives,
  programmes,
  people,
  bill,
  backHref,
  counts,
}: {
  values: { id?: string; executiveId: string; amount: string; spentOn: string; category: string; mode: string; description: string; paidTo: string; programmeId: string; spentBy: string };
  executives: Opt;
  programmes: Opt;
  people: Opt;
  bill?: { id: string; name: string } | null;
  backHref: string;
  /** Whether this person's expense counts at once (an approver) or waits for approval. */
  counts: boolean;
}) {
  const t = useT().money;
  const f = t.expenseForm;
  return (
    <ActionForm action={saveExpense}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <ExecutiveField executives={executives} value={values.executiveId} locked={Boolean(values.id)} />
      <TextField label={f.what} name="description" required defaultValue={values.description} placeholder={f.whatPlaceholder} maxLength={200} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={f.amount} name="amountPaise" inputMode="decimal" required defaultValue={values.amount} />
        <TextField label={f.date} name="spentOn" type="date" required defaultValue={values.spentOn} />
        <SelectField label={f.category} name="category" defaultValue={values.category} options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t.category[c] }))} />
        <SelectField label={f.mode} name="mode" required defaultValue={values.mode} placeholder={t.mode.choose} options={useModes()} />
      </div>
      <SelectField label={f.paidBy} name="spentBy" defaultValue={values.spentBy} options={[{ value: "", label: f.paidByOffice }, ...people]} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={f.paidTo} name="paidTo" defaultValue={values.paidTo} maxLength={120} />
        <SelectField label={f.programme} name="programmeId" defaultValue={values.programmeId} placeholder={f.noProgramme} options={programmes} />
      </div>
      <BillField current={bill} />
      <p className="text-sm text-muted">{counts ? f.countsAtOnce : f.needsApproval}</p>
      <FormActions>
        <Link href={backHref} className={buttonClass("secondary")}>
          {useT().common.cancel}
        </Link>
        <SubmitButton>{values.id ? f.save : f.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

/** "My money": a person adds an expense they paid themselves (opens in a popup). */
export function MyExpenseDialog({ executives, today }: { executives: Opt; today: string }) {
  const t = useT().money;
  const f = t.expenseForm;
  return (
    <DialogButton label={t.mine.add} title={t.mine.addTitle} description={t.mine.addHint}>
      <ActionForm action={saveMyExpense} resetOnSuccess closeOnSuccess>
        <ExecutiveField executives={executives} value={executives[0]?.value ?? ""} />
        <TextField label={f.what} name="description" required placeholder={f.whatPlaceholder} maxLength={200} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={f.amount} name="amountPaise" inputMode="decimal" required />
          <TextField label={f.date} name="spentOn" type="date" required defaultValue={today} />
          <SelectField label={f.category} name="category" defaultValue="TRAVEL" options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t.category[c] }))} />
          <SelectField label={f.mode} name="mode" required defaultValue="CASH" options={useModes()} />
        </div>
        <TextField label={f.paidTo} name="paidTo" maxLength={120} />
        <BillField />
        <FormActions>
          <SubmitButton>{f.add}</SubmitButton>
        </FormActions>
      </ActionForm>
    </DialogButton>
  );
}

/** Delete of an advance or an expense, with a question first. */
export function DeleteEntry({ id, kind }: { id: string; kind: "advance" | "expense" }) {
  const t = useT().money;
  const f = kind === "advance" ? t.advanceForm : t.expenseForm;
  return (
    <QuickActionForm action={deleteFinanceEntry} className="mt-4 flex flex-col items-end">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <ConfirmSubmit message={f.deleteAsk}>{f.delete}</ConfirmSubmit>
    </QuickActionForm>
  );
}

export function ApproveButton({ id }: { id: string }) {
  const t = useT().money;
  return (
    <QuickActionForm action={approveExpense}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={buttonClass("secondary", "sm")}>
        {t.pending.approve}
      </button>
    </QuickActionForm>
  );
}

export function RejectDialog({ id }: { id: string }) {
  const t = useT().money;
  return (
    <DialogButton label={t.pending.reject} title={t.pending.rejectTitle} variant="secondary" size="sm">
      <ActionForm action={rejectExpense} closeOnSuccess>
        <input type="hidden" name="id" value={id} />
        <TextAreaField label={t.pending.reason} name="reason" required hint={t.pending.reasonHint} maxLength={300} />
        <FormActions>
          <SubmitButton variant="danger">{t.pending.sendReject}</SubmitButton>
        </FormActions>
      </ActionForm>
    </DialogButton>
  );
}

export function CloseMonthButton({ executiveId, month, monthLabel }: { executiveId: string; month: string; monthLabel: string }) {
  const t = useT().money;
  return (
    <QuickActionForm action={closeMonth} className="flex flex-col items-start">
      <input type="hidden" name="executiveId" value={executiveId} />
      <input type="hidden" name="month" value={month} />
      <ConfirmSubmit message={t.closing.closeAsk.replace("{month}", monthLabel)} variant="secondary">
        {t.closing.close}
      </ConfirmSubmit>
    </QuickActionForm>
  );
}

export function ReopenDialog({ executiveId, month, monthLabel }: { executiveId: string; month: string; monthLabel: string }) {
  const t = useT().money;
  return (
    <DialogButton label={t.closing.reopen} title={t.closing.reopenTitle.replace("{month}", monthLabel)} description={t.closing.reopenHint} variant="secondary" size="sm">
      <ActionForm action={reopenMonth} closeOnSuccess>
        <input type="hidden" name="executiveId" value={executiveId} />
        <input type="hidden" name="month" value={month} />
        <TextAreaField label={t.closing.reason} name="reason" required maxLength={300} />
        <FormActions>
          <SubmitButton>{t.closing.reopenSend}</SubmitButton>
        </FormActions>
      </ActionForm>
    </DialogButton>
  );
}

export function StaffMoneyDialog({ executiveId, people, today }: { executiveId: string; people: Opt; today: string }) {
  const t = useT().money;
  const s = t.staff;
  return (
    <DialogButton label={s.record} title={s.recordTitle}>
      <ActionForm action={saveStaffMoney} resetOnSuccess closeOnSuccess>
        <input type="hidden" name="executiveId" value={executiveId} />
        <SelectField label={s.person} name="who" required placeholder={s.choosePerson} options={people} />
        <SelectField label={s.kind} name="kind" defaultValue="GIVEN" options={STAFF_MONEY_KINDS.map((k) => ({ value: k, label: s[k] }))} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={s.amount} name="amountPaise" inputMode="decimal" required />
          <TextField label={s.date} name="onDate" type="date" required defaultValue={today} />
        </div>
        <SelectField label={s.mode} name="mode" required defaultValue="CASH" options={useModes()} />
        <TextAreaField label={s.note} name="note" maxLength={300} />
        <FormActions>
          <SubmitButton>{s.save}</SubmitButton>
        </FormActions>
      </ActionForm>
    </DialogButton>
  );
}

export function DeleteStaffMoney({ id }: { id: string }) {
  const t = useT().money;
  return (
    <QuickActionForm action={deleteStaffMoney} className="flex flex-col items-end">
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit message={t.staff.deleteAsk}>{t.staff.delete}</ConfirmSubmit>
    </QuickActionForm>
  );
}
