"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, Field, TextInput } from "@/components/form";
import { WhenAsk } from "@/components/when-ask";
import { keepOddTimes, markTrip } from "@/app/(full)/programmes/trip-actions";
import { useT } from "@/i18n/client";
import type { AskWhen } from "@/lib/action-result";
import type { DayNote } from "@/lib/day-note";
import { Icon, IconTile } from "./icons";
import { Popup } from "./popup";

/** Small moving pictures beside a programme; everything they have to say is in the popup of a tap (owner, 26 Dec 2026). */
export function DayMark({ note, title }: { note: DayNote; /** Of the programme, for who hears the page. */ title: string }) {
  const t = useT();
  const w = t.trip;
  const [open, setOpen] = useState(false);
  const late = note.kind === "late";
  const head = late ? w.lateTitle : w.oddTitle;
  return (
    <>
      <button type="button" className={`day-mark ${late ? "is-late" : "is-odd"}`} aria-label={`${head}: ${title}`} title={head} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span aria-hidden="true">
          <Icon name={late ? "clock" : "ask"} />
        </span>
      </button>
      <Popup open={open} onClose={() => setOpen(false)} label={head}>
        <IconTile name={late ? "clock" : "ask"} tone={late ? "red" : "yellow"} />
        <h2 className="popup-ask">{head}</h2>
        <div className="clash-say">
          <b>{note.main}</b>
          <small>{note.more}</small>
        </div>
        {note.kind === "late" ? (
          <div className="popup-btns">
            <button type="button" className="btn-big btn-pri" data-first onClick={() => setOpen(false)}>
              {t.common.ok}
            </button>
            <Link href={note.href} className="btn-big btn-sec">
              {t.gapMark.see}
            </Link>
          </div>
        ) : (
          <div className="popup-btns">
            <Link href={`${note.href}?tab=travel&times=1`} className="btn-big btn-pri" data-first onClick={() => setOpen(false)}>
              {w.oddFix}
            </Link>
            <ActionForm action={keepOddTimes} submit={w.oddKeep} working={w.saving} className="odd-reason" keep>
              <input type="hidden" name="programmeId" value={note.programmeId} />
              <input type="hidden" name="shown" value={note.shown} />
              <Field label={w.oddReason} htmlFor="reason">
                <TextInput name="reason" maxLength={300} autoComplete="off" placeholder={w.oddReasonHint} />
              </Field>
            </ActionForm>
          </div>
        )}
      </Popup>
    </>
  );
}

/** On the programme's page: the time is over and nobody has marked it. The tap asks when it was. */
export function UnmarkedMark({ when, programmeId }: { when: AskWhen; programmeId: string }) {
  const w = useT().trip;
  const [open, setOpen] = useState(false);
  const label = when.step === "left" ? w.leftUnmarked : w.arrivedUnmarked;
  return (
    <>
      <button type="button" className="day-mark is-unmarked" aria-label={label} title={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span aria-hidden="true">
          <Icon name="bell" />
        </span>
      </button>
      <WhenAsk when={open ? when : null} action={markTrip} values={{ programmeId, step: when.step }} about={label} onClose={() => setOpen(false)} />
    </>
  );
}
