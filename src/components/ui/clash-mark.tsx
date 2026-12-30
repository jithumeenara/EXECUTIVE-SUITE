"use client";

import Link from "next/link";
import { useState } from "react";
import { countAgain, sayEnough } from "@/app/(full)/programmes/enough-actions";
import { QuickForm } from "@/components/form";
import { useT } from "@/i18n/client";
import { Icon, IconTile } from "./icons";
import { Popup } from "./popup";

export interface ClashWords {
  /** Said for the mark itself. */
  label: string;
  /** How late it may get. */
  late: string;
  /** When to leave, or what else to do. */
  todo: string;
  /** What it was worked out from. */
  why: string[];
  /** The page of the later one; none for a private programme the reader may not open. */
  href?: string;
  /** Too far by car: the page where a flight or train is added. */
  ticket?: string;
  /** "40 minutes are enough": the question, its button, what it sends, and where the next one's time is changed. */
  ask?: { say: string; yes: string; change: string; values: Record<string, string> };
}

/** The red "!" between two programmes that do not fit; a tap says how late, and turns it round where that may help. */
export function ClashMark({ words }: { words: ClashWords }) {
  const t = useT();
  const w = t.gapMark;
  const [open, setOpen] = useState(false);
  // "No, more is needed": then one of the two has to change.
  const [more, setMore] = useState(false);
  const ask = more ? undefined : words.ask;
  const show = () => {
    setMore(false);
    setOpen(true);
  };
  return (
    <>
      <button type="button" className="clash-mark" aria-label={words.label} aria-haspopup="dialog" onClick={show}>
        <span aria-hidden="true">!</span>
      </button>
      <Popup open={open} onClose={() => setOpen(false)} label={w.title}>
        <IconTile name={words.ticket ? "flight" : "warn"} tone="red" />
        <h2 className="popup-ask">{w.title}</h2>
        <div className="clash-say">
          <b>{words.late}</b>
          <b className="is-todo">{ask ? ask.say : more ? w.oneMoves : words.todo}</b>
          {ask ? null : words.why.map((x) => <small key={x}>{x}</small>)}
        </div>
        <div className="popup-btns">
          {ask ? (
            <>
              <QuickForm action={sayEnough} values={ask.values} className="btn-big btn-pri">
                {ask.yes}
              </QuickForm>
              <button type="button" className="btn-big btn-sec" data-first onClick={() => setMore(true)}>
                {w.more}
              </button>
            </>
          ) : (
            <>
              {words.ticket ? (
                <Link href={words.ticket as "/"} className="btn-big btn-pri">
                  {w.farAdd}
                </Link>
              ) : null}
              {more && words.ask ? (
                <>
                  <Link href={words.ask.change as "/"} className="btn-big btn-pri">
                    {w.change}
                  </Link>
                  <Link href={words.href as "/"} className="btn-big btn-sec">
                    {w.call}
                  </Link>
                </>
              ) : null}
              <button type="button" className={`btn-big ${words.ticket || more ? "btn-sec" : "btn-pri"}`} data-first onClick={() => setOpen(false)}>
                {t.common.ok}
              </button>
              {more || !words.href ? null : (
                <Link href={words.href as "/"} className="btn-big btn-sec">
                  {w.see}
                </Link>
              )}
            </>
          )}
        </div>
      </Popup>
    </>
  );
}

/** What the office said about the programme before: quiet, in the place of the mark; a tap takes it back. */
export function SaidMark({ id, label, say }: { id: string; label: string; say: string }) {
  const t = useT();
  const w = t.gapMark;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="said-mark press" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="check" />
        {label}
      </button>
      <Popup open={open} onClose={() => setOpen(false)} label={w.saidTitle}>
        <IconTile name="clock" tone="blue" />
        <h2 className="popup-ask">{w.saidTitle}</h2>
        <p className="note">{say}</p>
        <div className="popup-btns">
          <button type="button" className="btn-big btn-pri" data-first onClick={() => setOpen(false)}>
            {t.common.ok}
          </button>
          <QuickForm action={countAgain} values={{ id }} className="btn-big btn-sec">
            {w.countAgain}
          </QuickForm>
        </div>
      </Popup>
    </>
  );
}
