import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, requireUser, taskScope } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatDateTime, toInputDateTime } from "@/lib/time";
import { peopleOptions, programmeOptions } from "@/server/options";
import { TaskForm } from "../../task-form";
import { deleteTask } from "../../actions";

export const metadata: Metadata = { title: "Edit task" };

export default async function EditTaskPage({ params }: PageProps<"/tasks/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const task = await prisma.task.findFirst({ where: { id, AND: [await taskScope(user)] } }).catch(() => null);
  if (!task) notFound();
  const [people, programmes, history] = await Promise.all([
    peopleOptions(),
    programmeOptions(user),
    prisma.auditLog.findMany({ where: { entityType: "task", entityId: task.id }, orderBy: { id: "desc" }, take: 30, include: { actor: { select: { name: true } } } }),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit task" back={{ href: "/tasks", label: "Tasks" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <TaskForm
            people={people}
            programmes={programmes}
            values={{
              id: task.id,
              title: task.title,
              description: task.description ?? "",
              priority: task.priority,
              status: task.status,
              dueAt: toInputDateTime(task.dueAt),
              assigneeId: task.assigneeId ?? "",
              programmeId: task.programmeId ?? "",
            }}
          />
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader title="History" description={task.completedAt ? `Completed ${formatDateTime(task.completedAt)}` : "Not completed yet"} />
        <CardBody>
          {history.length === 0 ? (
            <p className="text-sm text-muted">No changes recorded.</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-col sm:flex-row sm:gap-3">
                  <span className="shrink-0 tabular-nums text-muted sm:w-40">{formatDateTime(h.createdAt)}</span>
                  <span className="min-w-0">
                    {h.summary}
                    <span className="text-muted"> · {h.actor?.name ?? "system"}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
      <LockForm action={deleteTask} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={task.id} />
        <ConfirmSubmit message="Delete this task?">Delete task</ConfirmSubmit>
      </LockForm>
    </div>
  );
}
