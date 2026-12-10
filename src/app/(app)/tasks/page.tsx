import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader, cn } from "@/components/ui";
import { canManage, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { TASK_PRIORITY, TASK_STATUS } from "@/lib/labels";
import { formatDateTime } from "@/lib/time";
import { TaskToggle } from "./task-toggle";

export const metadata: Metadata = { title: "Tasks" };

const FILTERS = { open: "Open", mine: "My tasks", done: "Completed", all: "All" } as const;
type Filter = keyof typeof FILTERS;

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requireUser();
  const manage = canManage(user);
  const sp = await searchParams;
  const filter: Filter = typeof sp.show === "string" && sp.show in FILTERS ? (sp.show as Filter) : "open";

  const scope = user.role === "executive" ? { assigneeId: user.id } : {};
  const where = {
    ...scope,
    ...(filter === "open" ? { status: { not: "DONE" as const } } : {}),
    ...(filter === "done" ? { status: "DONE" as const } : {}),
    ...(filter === "mine" ? { assigneeId: user.id, status: { not: "DONE" as const } } : {}),
  };
  const tasks = await prisma.task.findMany({
    where,
    include: { assignee: { select: { name: true } }, programme: { select: { id: true, title: true } } },
    orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 200,
  });
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Tasks"
        description="Follow-ups for programmes, travel and the office."
        actions={
          manage && (
            <ButtonLink href="/tasks/new">
              <Plus className="size-4" aria-hidden="true" /> Add task
            </ButtonLink>
          )
        }
      />
      <Chips items={(Object.keys(FILTERS) as Filter[]).filter((f) => manage || f !== "mine").map((f) => ({ href: `/tasks?show=${f}`, label: FILTERS[f], active: f === filter }))} />

      {tasks.length === 0 ? (
        <EmptyState title="No tasks here" description={filter === "open" ? "Everything is done." : undefined} action={manage && <ButtonLink href="/tasks/new">Add task</ButtonLink>} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {tasks.map((t) => {
              const overdue = t.status !== "DONE" && t.dueAt && t.dueAt < now;
              const canTick = manage || t.assigneeId === user.id;
              return (
                <li key={t.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <div className="pt-0.5">{canTick ? <TaskToggle id={t.id} done={t.status === "DONE"} title={t.title} /> : <span className="block size-7" />}</div>
                  <div className="min-w-0 flex-1">
                    {manage ? (
                      <Link href={`/tasks/${t.id}/edit`} className={cn("font-semibold hover:underline", t.status === "DONE" && "text-muted line-through")}>
                        {t.title}
                      </Link>
                    ) : (
                      <span className={cn("font-semibold", t.status === "DONE" && "text-muted line-through")}>{t.title}</span>
                    )}
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                      {t.assignee && <span>{t.assignee.name}</span>}
                      {t.dueAt && <span className={cn(overdue && "font-semibold text-brand-700")}>{overdue ? "Overdue · " : "Due "}{formatDateTime(t.dueAt)}</span>}
                      {t.programme && (
                        <Link href={`/programmes/${t.programme.id}`} className="hover:underline">
                          {t.programme.title}
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                    <Badge tone={TASK_PRIORITY[t.priority].tone}>{TASK_PRIORITY[t.priority].label}</Badge>
                    <Badge tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
