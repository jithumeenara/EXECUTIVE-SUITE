import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { dmy, fmt } from "@/i18n/format";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { TodoWork } from "@/server/programmes";

/** The work made from a promise: where its file is now; a tap opens it. */
export function TodoWorkLink({ t, work }: { t: Dictionary; work: TodoWork }) {
  const w = t.todo;
  const at = work.stage ? fmt(w.workAt, { stage: work.stage, date: dmy(work.since!) }) : w.workMade;
  return (
    <Link href={`/fund/work/${work.id}`} className={`todo-at is-work press${work.finished ? " is-done" : ""}`} aria-label={`${fmt(w.work, { name: work.name })}. ${at}. ${w.more}`}>
      <Icon name={work.finished ? "check" : "fund"} />
      <span>
        <b>{fmt(w.work, { name: work.name })}</b>
        <small>{at}</small>
      </span>
      <em>
        {w.more}
        <Icon name="next" />
      </em>
    </Link>
  );
}
