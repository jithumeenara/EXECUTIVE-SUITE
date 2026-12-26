"use client";

import Link from "next/link";
import { useState } from "react";
import { closeTodo, deleteTodo, setTodoDone } from "@/app/(full)/programmes/actions";
import { ActionForm, AskForm } from "@/components/form";
import { Icon, IconTile } from "@/components/ui/icons";
import { Popup } from "@/components/ui/popup";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";

export interface PromiseView {
  id: string;
  text: string;
  done: boolean;
  outcome: string | null;
  note: string | null;
  closedOn: string | null;
}

/**
 * A promise. It is not ticked (owner, 26 Dec 2026): it becomes a work and is kept when that work is
 * finished, or a person says that it was done without one, or why it cannot be done.
 */
export function PromiseRow({ promise: p, due, late, hasWork }: { promise: PromiseView; due: string | null; late: boolean; hasWork: boolean }) {
  const t = useT();
  const w = t.todo;
  const [how, setHow] = useState<"done" | "cannot" | null>(null);
  const [note, setNote] = useState("");
  const cannot = p.outcome === "cannot";
  const date = p.closedOn ? dmy(p.closedOn) : "";
  const ended = !p.done ? null : fmt(cannot ? w.cannotOn : p.outcome === "done" ? w.keptBy : p.outcome === "work" ? w.kept : w.ticked, { date, note: p.note ?? "" });
  const open = (x: "done" | "cannot") => {
    setNote("");
    setHow(x);
  };
  const question = how === "cannot" ? w.cannotAsk : w.withoutAsk;
  return (
    <div className={`promise${p.done ? (cannot ? " is-not" : " is-kept") : ""}`}>
      <div className="todo-line">
        <div className="todo-row">
          <span className="promise-mark" aria-hidden="true">
            <Icon name={!p.done ? "todo" : cannot ? "close" : "check"} />
          </span>
          <span className="todo-text">
            <b>{p.text}</b>
            {ended ? <small>{ended}</small> : due ? <small className={late ? "is-late" : undefined}>{due}</small> : null}
          </span>
        </div>
        <AskForm action={deleteTodo} values={{ id: p.id }} ask={t.ask.delete} about={p.text} label={`${w.delete}: ${p.text}`} className="icon-btn is-remove press">
          <Icon name="remove" />
        </AskForm>
      </div>
      {p.done ? (
        p.outcome === "work" ? null : (
          <div className="promise-acts">
            <AskForm action={setTodoDone} values={{ id: p.id, done: "0" }} ask={w.undoAsk} about={p.text} className="promise-quiet press">
              {w.reopen}
            </AskForm>
          </div>
        )
      ) : hasWork ? null : (
        <div className="promise-acts">
          <Link href={`/fund/work/new?todo=${p.id}`} className="pick is-first press">
            {w.toWork}
          </Link>
          <button type="button" className="pick press" aria-haspopup="dialog" onClick={() => open("cannot")}>
            {w.cannot}
          </button>
          <button type="button" className="promise-quiet press" aria-haspopup="dialog" onClick={() => open("done")}>
            {w.withoutWork}
          </button>
        </div>
      )}
      <Popup open={how !== null} onClose={() => setHow(null)} label={question}>
        <IconTile name={how === "cannot" ? "warn" : "check"} tone={how === "cannot" ? "red" : "green"} />
        <h2 className="popup-ask">{question}</h2>
        <p className="note">{p.text}</p>
        <ActionForm
          action={closeTodo}
          submit={t.common.ok}
          working={t.prog.saving}
          keep
          className="promise-form"
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setHow(null)}>
              {t.ask.cancel}
            </button>
          }
        >
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="how" value={how ?? ""} />
          {how === "cannot" ? (
            <div className="quick-times">
              {w.reasons.map((r) => (
                <button key={r} type="button" className="pick" aria-pressed={note === r} onClick={() => setNote(r)}>
                  {r}
                </button>
              ))}
            </div>
          ) : null}
          <textarea name="note" className="input" rows={3} maxLength={500} aria-label={question} aria-describedby={`hint-${p.id}`} value={note} onChange={(e) => setNote(e.target.value)} />
          <small className="field-hint" id={`hint-${p.id}`}>
            {how === "cannot" ? w.cannotHint : w.withoutHint}
          </small>
        </ActionForm>
      </Popup>
    </div>
  );
}
