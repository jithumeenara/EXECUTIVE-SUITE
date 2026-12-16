import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader, cn } from "@/components/ui";
import { EVERYONE, canManage, requireUser, taskScope } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffTasks } from "../_staff/tasks";
import { prisma } from "@/lib/db";
import { TASK_PRIORITIES, TASK_PRIORITY, TASK_STATUS } from "@/lib/labels";
import { addDaysKey, formatDateTime, istDayRange, todayKey } from "@/lib/time";
import { QuerySelect } from "@/components/pickers";
import { peopleOptions } from "@/server/options";
import { TaskToggle } from "./task-toggle";
import { SwipeRow } from "./swipe-row";

export const metadata: Metadata = { title: "Tasks" };

const FILTERS = { open: "Open", mine: "My tasks", done: "Completed", all: "All" } as const;
type Filter = keyof typeof FILTERS;
const DUE = { any: "Any due date", overdue: "Overdue", today: "Due today", week: "Due in 7 days", none: "No due date" } as const;
type Due = keyof typeof DUE;
const str = (v: unknown) => (typeof v === "string" ? v : "");

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requireUser(EVERYONE);
  if (isStaffUser(user)) return <StaffTasks user={user} />;
  const manage = canManage(user);
  const sp = await searchParams;
  const filter: Filter = typeof sp.show === "string" && sp.show in FILTERS ? (sp.show as Filter) : "open";

  // Optional filters (managers): who, priority, due. Unknown values are ignored.
  const who = manage && /^[A-Za-z0-9_-]{1,100}$/.test(str(sp.who)) ? str(sp.who) : "";
  const priority = (TASK_PRIORITIES as readonly string[]).includes(str(sp.priority)) ? (str(sp.priority) as (typeof TASK_PRIORITIES)[number]) : "";
  const due: Due = str(sp.due) in DUE ? (str(sp.due) as Due) : "any";
  const now = new Date();
  const today = istDayRange(todayKey());
  const dueWhere =
    due === "overdue" ? { dueAt: { lt: now } }
    : due === "today" ? { dueAt: { gte: today.start, lt: today.end } }
    : due === "week" ? { dueAt: { gte: now, lt: istDayRange(addDaysKey(todayKey(), 7)).start } }
    : due === "none" ? { dueAt: null }
    : {};

  const scope = await taskScope(user); // what this user may see at all
  const where = {
    AND: [scope],
    ...dueWhere,
    ...(priority ? { priority } : {}),
    ...(who ? { assigneeId: who } : {}),
    ...(filter === "open" ? { status: { not: "DONE" as const } } : {}),
    ...(filter === "done" ? { status: "DONE" as const } : {}),
    ...(filter === "mine" ? { assigneeId: user.id, status: { not: "DONE" as const } } : {}),
  };
  const [tasks, people] = await Promise.all([prisma.task.findMany({
    where,
    include: { assignee: { select: { name: true } }, programme: { select: { id: true, title: true } } },
    orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 200,
  }), manage ? peopleOptions() : Promise.resolve([])]);
  /** Link that keeps the other filters. */
  const href = (change: Record<string, string>) => {
    const q = new URLSearchParams({ show: filter, ...(who && { who }), ...(priority && { priority }), ...(due !== "any" && { due }), ...change });
    for (const [k, v] of [...q]) if (!v || v === "any") q.delete(k);
    return `/tasks?${q.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Tasks"
        description="Follow-ups for programmes, travel and the office."
        add={manage && { href: "/tasks/new", label: "Add task" }}
      />
      <Chips items={(Object.keys(FILTERS) as Filter[]).filter((f) => manage || f !== "mine").map((f) => ({ href: href({ show: f }), label: FILTERS[f], active: f === filter }))} />
      <div className="-mt-1 mb-4 flex flex-wrap gap-2">
        {manage && filter !== "mine" && (
          <QuerySelect param="who" value={who} label="Assigned to" options={[{ value: "", label: "Anyone" }, ...people]} />
        )}
        <QuerySelect param="priority" value={priority} label="Priority" options={[{ value: "", label: "Any priority" }, ...TASK_PRIORITIES.map((p) => ({ value: p, label: `${TASK_PRIORITY[p].label} priority` }))]} />
        <QuerySelect param="due" value={due} label="Due" options={(Object.keys(DUE) as Due[]).map((d) => ({ value: d, label: DUE[d] }))} />
        {(who || priority || due !== "any") && (
          <Link href={`/tasks?show=${filter}`} className="inline-flex h-10 items-center px-2 text-sm font-semibold text-brand-700 hover:underline">
            Clear filters
          </Link>
        )}
      </div>

      {tasks.length === 0 ? (
        <EmptyState title="No tasks here" description={filter === "open" ? "Everything is done." : undefined} action={manage && <ButtonLink href="/tasks/new">Add task</ButtonLink>} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {tasks.map((t) => {
              const overdue = t.status !== "DONE" && t.dueAt && t.dueAt < now;
              const canTick = manage || t.assigneeId === user.id;
              return (
                <SwipeRow key={t.id} id={t.id} done={t.status === "DONE"} enabled={canTick} className="flex items-start gap-3 px-4 py-3 sm:px-5">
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
                </SwipeRow>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
