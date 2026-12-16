// Tasks for a staff login: their own, open first, then the last ones done. Ticking works; nothing else.
import { Card, EmptyState, PageHeader, cn } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { prisma } from "@/lib/db";
import { formatTime, istDateKey, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDay } from "@/i18n/dates";
import type { StaffUser } from "@/server/staff-view";
import { TaskToggle } from "../tasks/task-toggle";

export async function StaffTasks({ user }: { user: StaffUser }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const d = t.staffDay;
  const select = { id: true, title: true, dueAt: true, status: true } as const;
  const [open, done] = await Promise.all([
    prisma.task.findMany({ where: { assigneeId: user.id, status: { not: "DONE" } }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 200, select }),
    prisma.task.findMany({ where: { assigneeId: user.id, status: "DONE" }, orderBy: { updatedAt: "desc" }, take: 10, select }),
  ]);
  const now = new Date();
  const today = todayKey();
  const when = (at: Date) => (istDateKey(at) === today ? formatTime(at) : `${shortDay(at, locale)} ${formatTime(at)}`);
  const list = (rows: typeof open) => (
    <Card>
      <ul className="divide-y divide-line">
        {rows.map((x) => {
          const isDone = x.status === "DONE";
          const overdue = !isDone && x.dueAt !== null && x.dueAt < now;
          return (
            <li key={x.id} className="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-5">
              <TaskToggle id={x.id} done={isDone} title={x.title} />
              <span className="min-w-0 flex-1">
                <span className={cn("block break-words font-semibold", isDone && "text-muted line-through")}>{x.title}</span>
                {x.dueAt && !isDone && <span className={cn("block text-sm", overdue ? "font-semibold text-brand-700" : "text-muted")}>{fmt(overdue ? d.overdue : d.due, { date: when(x.dueAt) })}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.nav.tasks} />
      <LiveRefresh />
      {open.length === 0 ? <EmptyState title={d.noTasks} /> : list(open)}
      {done.length > 0 && (
        <section aria-labelledby="done-tasks" className="mt-6">
          <h2 id="done-tasks" className="mb-2 px-1 text-sm font-semibold text-ink-soft">
            {d.doneTasks}
          </h2>
          {list(done)}
        </section>
      )}
    </div>
  );
}
