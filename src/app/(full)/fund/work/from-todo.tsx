"use client";

import { useState } from "react";
import { useInvalid } from "@/components/form";
import { Arrow, Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";

export interface TodoChoice {
  id: string;
  text: string;
  /** Where and when it was promised. */
  at: string;
}

/**
 * "Take from To do": the promise a new work is made from. Its words become the name of the work (they
 * can be changed), and To do then shows how far the work is.
 */
export function FromTodo({ choices, first, onPick }: { choices: TodoChoice[]; /** Chosen already, on To do or at the programme. */ first?: TodoChoice; onPick: (text: string) => void }) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<TodoChoice | null>(first ?? null);
  const [find, setFind] = useState("");
  const bad = useInvalid("todoId");
  if (choices.length === 0) return null;
  const words = find.trim().toLowerCase();
  const shown = words ? choices.filter((c) => `${c.text} ${c.at}`.toLowerCase().includes(words)) : choices;
  return (
    <>
      <input type="hidden" name="todoId" value={chosen?.id ?? ""} />
      {chosen ? (
        <div className={`from-todo${bad ? " is-bad" : ""}`}>
          <Icon name="todo" />
          <span>
            <b>{chosen.text}</b>
            {chosen.at ? <small>{chosen.at}</small> : null}
          </span>
          <button type="button" className="icon-btn press" aria-label={w.todoDrop} title={w.todoDrop} onClick={() => setChosen(null)}>
            <Icon name="close" />
          </button>
        </div>
      ) : (
        <button type="button" className="btn-big btn-sec from-todo-open" onClick={() => setOpen(true)}>
          <Icon name="todo" /> {w.fromTodo}
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} label={w.fromTodo}>
        <h2 className="sheet-title">{w.fromTodo}</h2>
        <p className="note">{w.fromTodoHint}</p>
        {choices.length > 6 ? <input type="search" className="input" value={find} onChange={(e) => setFind(e.target.value)} placeholder={w.todoFind} aria-label={w.todoFind} autoComplete="off" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} /> : null}
        <div className="list-box from-todo-list">
          {shown.map((c) => (
            <button
              key={c.id}
              type="button"
              className="list-row"
              onClick={() => {
                setChosen(c);
                onPick(c.text);
                setOpen(false);
              }}
            >
              <span>
                {c.text}
                {c.at ? <small>{c.at}</small> : null}
              </span>
              <Arrow />
            </button>
          ))}
          {shown.length ? null : <p className="empty">{w.todoNone}</p>}
        </div>
      </Sheet>
    </>
  );
}
