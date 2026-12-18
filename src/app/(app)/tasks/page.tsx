import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader, cn } from "@/components/ui";
import { EVERYONE, canManage, requireUser, taskScope } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffTasks } from "../_staff/tasks";
import { prisma } from "@/lib/db";
import { TASK_PRIORITIES, TASK_PRIORITY, TASK_STATUS } from "@/lib/labels";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { actorName } from "@/lib/hidden-admin";
import { addDaysKey, formatTime, istDayRange, todayKey } from "@/lib/time";
import { QuerySelect } from "@/components/pickers";
import { peopleOptions } from "@/server/options";
import { TaskToggle } from "./task-toggle";
import { fullWhere } from "@/server/programme-privacy";
import { SwipeRow } from "./swipe-row";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).tasks.title };
}

const FILTERS = ["open", "mine", "done", "all"] as const;
type Filter = (typeof FILTERS)[number];
const DUE = ["any", "overdue", "today", "week", "none"] as const;
type Due = (typeof DUE)[number];
const str = (v: unknown) => (typeof v === "string" ? v : "");

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const [user, dict, locale] = await Promise.all([requireUser(EVERYONE), getDictionary(), getLocale()]);
  const t = dict.tasks;
  const tt = t; // `t` is a task inside the list below
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  if (isStaffUser(user)) return <StaffTasks user={user} />;
  const manage = canManage(user);
  const sp = await searchParams;
  const filter: Filter = typeof sp.show === "string" && (FILTERS as readonly string[]).includes(sp.show) ? (sp.show as Filter) : "open";

  // Optional filters (managers): who, priority, due. Unknown values are ignored.
  // Only people this user may see (src/lib/hidden-admin.ts): another id is ignored, never echoed.
  const people = manage ? await peopleOptions(user.role) : [];
  const who = manage && people.some((p) => p.value === str(sp.who)) ? str(sp.who) : "";
  const priority = (TASK_PRIORITIES as readonly string[]).includes(str(sp.priority)) ? (str(sp.priority) as (typeof TASK_PRIORITIES)[number]) : "";
  const due: Due = (DUE as readonly string[]).includes(str(sp.due)) ? (str(sp.due) as Due) : "any";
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
  const [tasks] = await Promise.all([prisma.task.findMany({
    where,
    include: { assignee: { select: { name: true, role: true } }, programme: { select: { id: true, title: true } } },
    orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 200,
  })]);
  // A task given to this person about a private programme they were not given: the task shows, the programme does not.
  const linked = [...new Set(tasks.flatMap((x) => (x.programme ? [x.programme.id] : [])))];
  const seen = new Set(linked.length ? (await prisma.programme.findMany({ where: { id: { in: linked }, ...fullWhere(user) }, select: { id: true } })).map((p) => p.id) : []);
  /** Link that keeps the other filters. */
  const href = (change: Record<string, string>) => {
    const q = new URLSearchParams({ show: filter, ...(who && { who }), ...(priority && { priority }), ...(due !== "any" && { due }), ...change });
    for (const [k, v] of [...q]) if (!v || v === "any") q.delete(k);
    return `/tasks?${q.toString()}`;
  };

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.desc}
        add={manage && { href: "/tasks/new", label: t.add }}
      />
      <Chips items={FILTERS.filter((f) => manage || f !== "mine").map((f) => ({ href: href({ show: f }), label: t.filter[f], active: f === filter }))} />
      <div className="-mt-1 mb-4 flex flex-wrap gap-2">
        {manage && filter !== "mine" && (
          <QuerySelect param="who" value={who} label={t.assignedTo} options={[{ value: "", label: t.anyone }, ...people]} />
        )}
        <QuerySelect param="priority" value={priority} label={t.priorityLabel} options={[{ value: "", label: t.anyPriority }, ...TASK_PRIORITIES.map((p) => ({ value: p, label: fmt(t.priorityOf, { name: t.priority[p] }) }))]} />
        <QuerySelect param="due" value={due} label={t.dueLabel} options={DUE.map((d) => ({ value: d, label: t.due[d] }))} />
        {(who || priority || due !== "any") && (
          <Link href={`/tasks?show=${filter}`} className="inline-flex h-10 items-center px-2 text-sm font-semibold text-brand-700 hover:underline">
            {t.clear}
          </Link>
        )}
      </div>

      {tasks.length === 0 ? (
        <EmptyState title={t.none} description={filter === "open" ? t.allDone : undefined} action={manage && <ButtonLink href="/tasks/new">{t.add}</ButtonLink>} />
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
                      {actorName(t.assignee, user.role) && <span>{actorName(t.assignee, user.role)}</span>}
                      {t.dueAt && <span className={cn(overdue && "font-semibold text-brand-700")}>{fmt(overdue ? tt.overdueAt : tt.dueAt, { when: dt(t.dueAt) })}</span>}
                      {t.programme && seen.has(t.programme.id) && (
                        <Link href={`/programmes/${t.programme.id}`} className="hover:underline">
                          {t.programme.title}
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                    <Badge tone={TASK_PRIORITY[t.priority].tone}>{tt.priority[t.priority]}</Badge>
                    <Badge tone={TASK_STATUS[t.status].tone}>{tt.status[t.status]}</Badge>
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
