import { io } from "next/cache";
import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { kindIcon } from "@/components/ui/icon-map";
import { Icon } from "@/components/ui/icons";
import { BackLink, Empty, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { dmy, fmt } from "@/i18n/format";
import type { CurrentUser } from "@/lib/authz";
import { eyesOf } from "@/server/private";
import { todayKey } from "@/lib/time";
import { doneTodos, openTodos, type TodoRow } from "@/server/programmes";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { TodoWorkLink } from "@/components/todo-work";
import { PromiseRow } from "@/components/promise-row";
import { TodoTick } from "@/app/(full)/programmes/programme-parts";

const dueWords = (t: Dictionary, d: TodoRow, today: string) => (!d.dueOn ? null : d.dueOn < today && !d.done ? fmt(t.todo.past, { date: dmy(d.dueOn).slice(0, 5) }) : dmy(d.dueOn).slice(0, 5));

/** The programme it was promised at; a tap opens it. */
function PromisedAt({ t, p }: { t: Dictionary; p: NonNullable<TodoRow["programme"]> }) {
  const title = p.title;
  return (
    <Link href={`/programmes/${p.id}`} className="todo-at press" aria-label={`${fmt(t.todo.at, { title })}, ${dmy(p.date)}. ${t.todo.more}`}>
      <Icon name={kindIcon(p.kind)} />
      <span>
        <b>{title}</b>
        <small>{fmt(t.todo.on, { date: dmy(p.date) })}</small>
      </span>
      <em>
        {t.todo.more}
        <Icon name="next" />
      </em>
    </Link>
  );
}

// ചെയ്യാനുള്ളവ (app-13): promises still open, the late ones marked; closed ones stay a while below. Only
// something that belongs to no programme any more is simply ticked.
export default signedIn(async function TodoPage({ user }: { user: CurrentUser }) {
  await io();
  const t = await getDictionary();
  const today = todayKey();
  const [open, done] = await eyesOf(user.id).then((eyes) => Promise.all([openTodos(eyes), doneTodos(new Date(), eyes)]));
  const list = (rows: TodoRow[]) => (
    <ul className="todo-list">
      {rows.map((d) => {
        return (
          <li key={d.id}>
            {d.programme || d.work || d.outcome ? (
              <PromiseRow key={String(d.done)} promise={d} due={dueWords(t, d, today)} late={!!d.dueOn && d.dueOn < today} hasWork={!!d.work} />
            ) : (
              <TodoTick id={d.id} done={d.done} text={d.text} due={dueWords(t, d, today)} late={!d.done && !!d.dueOn && d.dueOn < today} />
            )}
            {d.programme ? <PromisedAt t={t} p={d.programme} /> : null}
            {d.work ? <TodoWorkLink t={t} work={d.work} /> : null}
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
