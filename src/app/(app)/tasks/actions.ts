"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { assertSeesProgramme } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { AuthorizationError, EVERYONE, MANAGERS, assertExecutiveVisible, authorize, taskScope, type CurrentUser } from "@/lib/authz";

/** The task, if this user may see it (see taskScope). */
async function visibleTask(user: CurrentUser, id: string) {
  return prisma.task.findFirst({ where: { id, AND: [await taskScope(user)] } });
}
import { enumOf, errorState, formObject, optionalIstDateTime, optionalText, optionalUuid, requiredText, zodErrors, type FormState } from "@/lib/forms";
import { TASK_PRIORITIES, TASK_PRIORITY, TASK_STATUS, TASK_STATUSES } from "@/lib/labels";
import { formatDateTime } from "@/lib/time";
import { KEEP_HIDDEN, isGlobalAdmin, seesGlobalAdmin } from "@/lib/hidden-admin";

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

    if (data.programmeId) {
      const prog = await prisma.programme.findUnique({ where: { id: data.programmeId }, select: { executiveId: true } });
      if (!prog) return { error: "Choose a valid programme.", fieldErrors: { programmeId: "Choose a valid programme." } };
      await assertExecutiveVisible(user, prog.executiveId);
      await assertSeesProgramme(user, data.programmeId);
    }
    if (id && !(await visibleTask(user, id))) throw new AuthorizationError("This task no longer exists.");
    // "keep": the person already holding the task, whom this user may not see (src/lib/hidden-admin.ts).
    if (data.assigneeId === KEEP_HIDDEN) data.assigneeId = id ? ((await prisma.task.findUnique({ where: { id }, select: { assigneeId: true } }))?.assigneeId ?? null) : null;
    if (data.assigneeId) {
      const assignee = await prisma.user.findUnique({ where: { id: data.assigneeId }, select: { id: true, deletedAt: true, role: true } });
      // The Global Administrator is nobody's choice but their own (a task they already hold may stay).
      const hidden = assignee && isGlobalAdmin(assignee.role) && !seesGlobalAdmin(user.role) && !(id && (await prisma.task.count({ where: { id, assigneeId: assignee.id } })) > 0);
      if (!assignee || assignee.deletedAt || hidden) return { error: "Choose a valid person.", fieldErrors: { assigneeId: "Choose a valid person." } };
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
        const changes: string[] = [];
        if (before.status !== data.status) changes.push(`status ${TASK_STATUS[before.status].label} → ${TASK_STATUS[data.status].label}`);
        if (before.priority !== data.priority) changes.push(`priority ${TASK_PRIORITY[before.priority].label} → ${TASK_PRIORITY[data.priority].label}`);
        if ((before.dueAt?.getTime() ?? null) !== (data.dueAt?.getTime() ?? null)) changes.push(`due ${data.dueAt ? formatDateTime(data.dueAt) : "none"}`);
        if (before.assigneeId !== data.assigneeId) changes.push("assignee changed");
        await audit(tx, { actorId: user.id, action: "task.update", entityType: "task", entityId: id, summary: `Updated task “${data.title}”${changes.length ? `: ${changes.join(", ")}` : ""}` });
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
  // Staff logins tick only tasks given to them (taskScope).
  const user = await authorize(EVERYONE);
  const id = z.uuid().parse(formData.get("id"));
  const done = formData.get("done") === "true";
  const task = await visibleTask(user, id);
  if (!task) throw new AuthorizationError("This task no longer exists.");
  await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id }, data: { status: done ? "DONE" : "OPEN", completedAt: done ? new Date() : null } });
    await audit(tx, { actorId: user.id, action: done ? "task.complete" : "task.reopen", entityType: "task", entityId: id, summary: `${done ? "Completed" : "Reopened"} task “${task.title}”` });
  });
  revalidatePath("/", "layout");
}

export async function deleteTask(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = z.uuid().parse(formData.get("id"));
  if (!(await visibleTask(user, id))) throw new AuthorizationError("This task no longer exists.");
  await prisma.$transaction(async (tx) => {
    const t = await tx.task.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "task.delete", entityType: "task", entityId: id, summary: `Deleted task “${t.title}”` });
  });
  revalidatePath("/", "layout");
  redirect("/tasks");
}
