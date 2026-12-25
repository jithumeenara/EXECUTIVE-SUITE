"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { Sheet } from "@/components/ui/sheet";
import { StatusIcon, statusClass } from "@/components/ui/status";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { acceptInvitation, addTodo, declineInvitation, deleteProgramme, markProgramme, postponeProgramme, setTodoDone } from "./actions";

/** പങ്കെടുത്തു · മാറ്റിവെച്ചു · പങ്കെടുത്തില്ല. A pressed one, tapped again, goes back to not marked. */
export function MarkButtons({ id, version, stored, date }: { id: string; version: number; stored: string; date: string }) {
  const t = useT();
  const w = t.prog;
  const [askDay, setAskDay] = useState(false);
  const [state, run, pending] = useActionState(markProgramme, null);
  const done = stored === "attended";
  const no = stored === "missed" || stored === "cancelled";
  const put = stored === "postponed";
  const send = (mark: string) => {
    const f = new FormData();
    f.set("id", id);
    f.set("version", String(version));
    f.set("mark", mark);
    return f;
  };
  return (
    <>
      <div className="mark-row" aria-busy={pending || undefined}>
        <form action={() => run(send(done ? "planned" : "attended"))}>
          <button type="submit" className={`mark-btn ${statusClass("done")}${done && state?.ok ? " just-marked" : ""}`} aria-pressed={done} disabled={pending || put}>
            <StatusIcon status="done" />
            {w.attended}
          </button>
        </form>
        <button type="button" className={`mark-btn ${statusClass("put")}`} aria-pressed={put || askDay} aria-expanded={askDay} disabled={pending || put || done || no} onClick={() => setAskDay((v) => !v)}>
          <StatusIcon status="put" />
          {w.postponed}
        </button>
        <form action={() => run(send(no ? "planned" : "missed"))}>
          <button type="submit" className={`mark-btn ${statusClass("no")}`} aria-pressed={no} disabled={pending || put}>
            <StatusIcon status="no" />
            {w.notAttended}
          </button>
        </form>
      </div>
      {state && state.say ? (
        <p className={`form-answer ${state.ok ? "is-ok" : "is-error"}`} role={state.ok ? "status" : "alert"}>
          {t.refusals[state.say]}
        </p>
      ) : null}
      {askDay && !put ? (
        <ActionForm action={postponeProgramme} submit={w.postpone} working={w.saving} keep anyway={w.anywayEdit} className="postpone-form">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
          <Field label={w.newDate} htmlFor="day">
            <TextInput name="day" type="date" min={date} required />
          </Field>
        </ActionForm>
      ) : null}
    </>
  );
}

/** സ്വീകരിക്കുക, with the clash check (a clash asks "accept anyway"). */
export function InviteAccept({ id, version }: { id: string; version: number }) {
  const w = useT().prog;
  return (
    <ActionForm action={acceptInvitation} submit={w.accept} working={w.saving} keep anyway={w.anyway} className="invite-accept">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
    </ActionForm>
  );
}

/** പറ്റില്ല: a polite reply to copy or send by WhatsApp yourself; the app never sends it. */
export function DeclineSheet({ id, version, text, wa }: { id: string; version: number; text: string; wa: string | null }) {
  const w = useT().prog;
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState(text);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button type="button" className="btn-big btn-sec" onClick={() => setOpen(true)}>
        {w.decline}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.declineTitle}>
        <h2 className="sheet-title">{w.declineTitle}</h2>
        <p className="note">{w.declineHint}</p>
        <ActionForm action={declineInvitation} submit={w.declineSave} working={w.saving} keep className="decline-form">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
          <label className="sr-only" htmlFor="reply">
            {w.replyLabel}
          </label>
          <textarea id="reply" name="reply" className="input" rows={6} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="two">
            <button
              type="button"
              className="btn-big btn-sec"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(reply);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? w.copied : w.copy}
            </button>
            <a className="btn-big btn-sec" href={`https://wa.me/${wa ?? ""}?text=${encodeURIComponent(reply)}`} target="_blank" rel="noopener noreferrer">
              {w.whatsapp}
            </a>
          </div>
        </ActionForm>
      </Sheet>
    </>
  );
}

/** A promise: tap the circle to tick it done (or back). */
export function TodoTick({ id, done, text, due, late, note }: { id: string; done: boolean; text: string; due: string | null; late: boolean; note?: string }) {
  return (
    <QuickForm action={setTodoDone} values={{ id, done: done ? "0" : "1" }} className={`todo-row${done ? " is-done" : ""}`} pressed={done}>
      <span className="todo-tick" aria-hidden="true">
        {done ? (
          <svg viewBox="0 0 16 16">
            <path d="M3 8.5l3.2 3L13 4.5" />
          </svg>
        ) : null}
      </span>
      <span className="todo-text">
        <b>{text}</b>
        {due || note ? (
          <small>
            {due ? <span className={late ? "is-late" : undefined}>{due}</span> : null}
            {due && note ? " · " : null}
            {note}
          </small>
        ) : null}
      </span>
    </QuickForm>
  );
}

/** "എന്ത് ഉറപ്പ് നൽകി?" with a day and ചേർക്കുക. */
export function TodoAdd({ programmeId }: { programmeId: string }) {
  const w = useT().prog;
  return (
    <ActionForm action={addTodo} submit={w.promiseAdd} working={w.saving} className="todo-add">
      <input type="hidden" name="programmeId" value={programmeId} />
      <label className="sr-only" htmlFor="todo-text">
        {w.promiseAsk}
      </label>
      <TextInput name="text" id="todo-text" placeholder={w.promiseAsk} autoComplete="off" maxLength={500} />
      <label className="sr-only" htmlFor="todo-due">
        {w.promiseBy}
      </label>
      <TextInput name="dueOn" id="todo-due" type="date" />
    </ActionForm>
  );
}

/** "Delete this programme": the bin in the header opens a sheet asking once more. */
export function DeleteSheet({ id, version, title, promises }: { id: string; version: number; title: string; promises: boolean }) {
  const w = useT().prog;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-btn is-remove press" aria-label={w.delete} title={w.delete} onClick={() => setOpen(true)}>
        <Icon name="remove" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.delete}>
        <h2 className="sheet-title">{fmt(w.deleteTitle, { title })}</h2>
        <p className="note">{w.deleteHint}</p>
        {promises ? <p className="note">{w.deletePromises}</p> : null}
        <ActionForm
          action={deleteProgramme}
          submit={w.deleteYes}
          working={w.deleting}
          className="delete-form"
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.keep}
            </button>
          }
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
        </ActionForm>
      </Sheet>
    </>
  );
}
