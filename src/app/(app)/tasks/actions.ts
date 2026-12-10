"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, authorize } from "@/lib/authz";
import { enumOf, errorState, formObject, optionalIstDateTime, optionalText, optionalUuid, requiredText, zodErrors, type FormState } from "@/lib/forms";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/labels";

const TaskSchema = z.object({
  id: z.string().optional(),
  title: requiredText("Title", 200),
  description: optionalText(2000),
  priority: enumOf(TASK_PRIORITIES, "priority"),
  status: enumOf(TASK_STATUSES, "status"),
  dueAt: optionalIstDateTime("Due"),
  assigneeId: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v)),
  programmeId: optionalUuid,
});

export async function saveTask(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = TaskSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...data } = parsed.data;

    if (data.assigneeId) {
      const assignee = await prisma.user.findUnique({ where: { id: data.assigneeId }, select: { id: true } });
      if (!assignee) return { error: "Choose a valid person.", fieldErrors: { assigneeId: "Choose a valid person." } };
    }

    const completedAt = data.status === "DONE" ? new Date() : null;
    await prisma.$transaction(async (tx) => {
      if (id) {
        const before = await tx.task.findUnique({ where: { id } });
        if (!before) throw new AuthorizationError("This task no longer exists.");
        await tx.task.update({
          where: { id },
          data: { ...data, completedAt: data.status === "DONE" ? (before.completedAt ?? completedAt) : null },
        });
        await audit(tx, { actorId: user.id, action: "task.update", entityType: "task", entityId: id, summary: `Updated task “${data.title}”` });
      } else {
        const t = await tx.task.create({ data: { ...data, completedAt, createdById: user.id } });
        await audit(tx, { actorId: user.id, action: "task.create", entityType: "task", entityId: t.id, summary: `Created task “${data.title}”` });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/tasks");
}

/** Tick/untick from lists. Executives may tick their own tasks. */
export async function toggleTask(formData: FormData) {
  const user = await authorize();
  const id = z.uuid().parse(formData.get("id"));
  const done = formData.get("done") === "true";
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) return;
  if (user.role === "executive" && task.assigneeId !== user.id) throw new AuthorizationError();
  await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id }, data: { status: done ? "DONE" : "OPEN", completedAt: done ? new Date() : null } });
    await audit(tx, { actorId: user.id, action: done ? "task.complete" : "task.reopen", entityType: "task", entityId: id, summary: `${done ? "Completed" : "Reopened"} task “${task.title}”` });
  });
  revalidatePath("/", "layout");
}

export async function deleteTask(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = z.uuid().parse(formData.get("id"));
  await prisma.$transaction(async (tx) => {
    const t = await tx.task.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "task.delete", entityType: "task", entityId: id, summary: `Deleted task “${t.title}”` });
  });
  revalidatePath("/", "layout");
  redirect("/tasks");
}
