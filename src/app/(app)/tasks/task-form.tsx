"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { TASK_PRIORITIES, TASK_PRIORITY, TASK_STATUSES, TASK_STATUS } from "@/lib/labels";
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
  return (
    <ActionForm action={saveTask}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label="Title" name="title" required defaultValue={values.title} maxLength={200} />
      <TextAreaField label="Details" name="description" defaultValue={values.description} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Priority" name="priority" defaultValue={values.priority} options={TASK_PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY[p].label }))} />
        <SelectField label="Status" name="status" defaultValue={values.status} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS[s].label }))} />
        <TextField label="Due" name="dueAt" type="datetime-local" defaultValue={values.dueAt} hint="India time (IST)" />
        <SelectField label="Assigned to" name="assigneeId" defaultValue={values.assigneeId} placeholder="Nobody yet" options={people} />
      </div>
      <SelectField label="Related programme" name="programmeId" defaultValue={values.programmeId} placeholder="None" options={programmes} />
      <FormActions>
        <Link href="/tasks" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save task" : "Add task"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
