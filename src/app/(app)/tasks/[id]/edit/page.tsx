import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, requireUser, taskScope } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatTime, toInputDateTime } from "@/lib/time";
import { peopleOptions, programmeOptions } from "@/server/options";
import { auditVisibleTo } from "@/server/hidden-admin";
import { KEEP_HIDDEN, isGlobalAdmin, seesGlobalAdmin } from "@/lib/hidden-admin";
import { TaskForm } from "../../task-form";
import { deleteTask } from "../../actions";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).tasks.form.editTitle };
}

export default async function EditTaskPage({ params }: PageProps<"/tasks/[id]/edit">) {
  const [user, dict, locale] = await Promise.all([requireUser(MANAGERS), getDictionary(), getLocale()]);
  const t = dict.tasks;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const { id } = await params;
  const task = await prisma.task.findFirst({ where: { id, AND: [await taskScope(user)] }, include: { assignee: { select: { role: true } } } }).catch(() => null);
  if (!task) notFound();
  // A task the Global Administrator holds keeps them, without their id in the page (src/lib/hidden-admin.ts).
  const hiddenHolder = isGlobalAdmin(task.assignee?.role) && !seesGlobalAdmin(user.role);
  const [people, programmes, history] = await Promise.all([
    peopleOptions(user.role).then((list) => (hiddenHolder ? [{ value: KEEP_HIDDEN, label: dict.common.anAdmin }, ...list] : list)),
    programmeOptions(user),
    prisma.auditLog.findMany({ where: { entityType: "task", entityId: task.id, AND: [await auditVisibleTo(user.role)] }, orderBy: { id: "desc" }, take: 30, include: { actor: { select: { name: true } } } }),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.form.editTitle} back={{ href: "/tasks", label: t.form.back }} />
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
              assigneeId: hiddenHolder ? KEEP_HIDDEN : (task.assigneeId ?? ""),
              programmeId: task.programmeId ?? "",
            }}
          />
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader title={t.edit.history} description={task.completedAt ? fmt(t.edit.completed, { when: dt(task.completedAt) }) : t.edit.notCompleted} />
        <CardBody>
          {history.length === 0 ? (
            <p className="text-sm text-muted">{t.edit.noChanges}</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-col sm:flex-row sm:gap-3">
                  <span className="shrink-0 tabular-nums text-muted sm:w-40">{dt(h.createdAt)}</span>
                  <span className="min-w-0">
                    {h.summary}
                    <span className="text-muted"> · {h.actor?.name ?? t.edit.system}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
      <LockForm action={deleteTask} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={task.id} />
        <ConfirmSubmit message={t.edit.confirmDelete}>{t.edit.delete}</ConfirmSubmit>
      </LockForm>
    </div>
  );
}
