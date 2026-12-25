"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { IconTile } from "./icons";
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
  href: string;
}

/** The red "!" between two programmes that do not fit; a tap says how late, and when to leave. */
export function ClashMark({ words }: { words: ClashWords }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="clash-mark" aria-label={words.label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span aria-hidden="true">!</span>
      </button>
      <Popup open={open} onClose={() => setOpen(false)} label={t.gapMark.title}>
        <IconTile name="warn" tone="red" />
        <h2 className="popup-ask">{t.gapMark.title}</h2>
        <div className="clash-say">
          <b>{words.late}</b>
          <b className="is-todo">{words.todo}</b>
          {words.why.map((x) => (
            <small key={x}>{x}</small>
          ))}
        </div>
        <div className="popup-btns">
          <button type="button" className="btn-big btn-pri" data-first onClick={() => setOpen(false)}>
            {t.common.ok}
          </button>
          <Link href={words.href} className="btn-big btn-sec">
            {t.gapMark.see}
          </Link>
        </div>
      </Popup>
    </>
  );
}
