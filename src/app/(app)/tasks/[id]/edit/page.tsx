import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toInputDateTime } from "@/lib/time";
import { peopleOptions, programmeOptions } from "@/server/options";
import { TaskForm } from "../../task-form";
import { deleteTask } from "../../actions";

export const metadata: Metadata = { title: "Edit task" };

export default async function EditTaskPage({ params }: PageProps<"/tasks/[id]/edit">) {
  await requireUser(MANAGERS);
  const { id } = await params;
  const task = await prisma.task.findUnique({ where: { id } }).catch(() => null);
  if (!task) notFound();
  const [people, programmes] = await Promise.all([peopleOptions(), programmeOptions()]);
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
      <form action={deleteTask} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={task.id} />
        <ConfirmSubmit message="Delete this task?">Delete task</ConfirmSubmit>
      </form>
    </div>
  );
}
