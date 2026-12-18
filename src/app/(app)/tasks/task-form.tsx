"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/labels";
import { useT } from "@/i18n/client";
import { saveTask } from "./actions";

export interface TaskFormValues {
  id?: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  dueAt: string;
  assigneeId: string;
  programmeId: string;
}

export function TaskForm({
  values,
  people,
  programmes,
}: {
  values: TaskFormValues;
  people: { value: string; label: string }[];
  programmes: { value: string; label: string }[];
}) {
  const dict = useT().tasks;
  const t = dict.form;
  return (
    <ActionForm action={saveTask}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label={t.title} name="title" required defaultValue={values.title} maxLength={200} />
      <TextAreaField label={t.details} name="description" defaultValue={values.description} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t.priority} name="priority" defaultValue={values.priority} options={TASK_PRIORITIES.map((p) => ({ value: p, label: dict.priority[p] }))} />
        <SelectField label={t.status} name="status" defaultValue={values.status} options={TASK_STATUSES.map((s) => ({ value: s, label: dict.status[s] }))} />
        <TextField label={t.due} name="dueAt" type="datetime-local" defaultValue={values.dueAt} hint={t.dueHint} />
        <SelectField label={t.assignedTo} name="assigneeId" defaultValue={values.assigneeId} placeholder={t.nobody} options={people} />
      </div>
      <SelectField label={t.programme} name="programmeId" defaultValue={values.programmeId} placeholder={t.none} options={programmes} />
      <FormActions>
        <Link href="/tasks" className={buttonClass("secondary")}>
          {t.cancel}
        </Link>
        <SubmitButton>{values.id ? t.save : t.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
