import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Empty, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { dmy, fmt } from "@/i18n/format";
import { todayKey } from "@/lib/time";
import { doneTodos, openTodos, type TodoRow } from "@/server/programmes";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { TodoTick } from "@/app/(full)/programmes/programme-parts";

function note(t: Dictionary, d: TodoRow, today: string) {
  const day = d.dueOn ? (d.dueOn < today && !d.done ? fmt(t.todo.past, { date: dmy(d.dueOn).slice(0, 5) }) : dmy(d.dueOn).slice(0, 5)) : null;
  const where = d.programme ? (d.programme.kind === "private" ? t.prog.privateBusy : d.programme.title) : null;
  return { due: day, where };
}

// ചെയ്യാനുള്ളവ (app-13): promises not done yet, the late ones marked; ticked ones stay a while below.
export default signedIn(async function TodoPage() {
  await io();
  const t = await getDictionary();
  const today = todayKey();
  const [open, done] = await Promise.all([openTodos(), doneTodos(new Date())]);
  const list = (rows: TodoRow[]) => (
    <ul className="todo-list">
      {rows.map((d) => {
        const n = note(t, d, today);
        return (
          <li key={d.id}>
            <TodoTick id={d.id} done={d.done} text={d.text} due={n.due} late={!d.done && !!d.dueOn && d.dueOn < today} note={n.where ?? undefined} />
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      <PageHeader title={t.todo.title} leading={<BackLink href="/more" label={t.common.back} />} />
      <PageBody>
        <div className="todo-page">
          {open.length === 0 ? <Empty>{t.todo.none}</Empty> : list(open)}
          <Note>{t.todo.note}</Note>
          {done.length ? (
            <>
              <SectionTitle>{t.todo.doneTitle}</SectionTitle>
              {list(done)}
            </>
          ) : null}
        </div>
      </PageBody>
    </>
  );
});
