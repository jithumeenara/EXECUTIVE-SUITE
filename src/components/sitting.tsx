"use client";

import { useState, type FormEvent } from "react";
import { editSession } from "@/app/(tabs)/session-actions";
import { addSittingDays, removeDelhiDay } from "@/app/(tabs)/where-actions";
import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { TimeField } from "@/components/time-field";
import { Sheet } from "@/components/ui/sheet";
import { Assembly, Parliament } from "@/components/where-now";
import { useT } from "@/i18n/client";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { sessionStart, type SessionDay } from "@/lib/session-edit";
import { sittingDays } from "@/lib/sitting-days";

/** The member's own house: the other one is never shown. */
export type House = "parliament" | "assembly";

/** A Parliament day marked by hand before sittings came on the schedule: it can be taken away. */
export function ParliamentMark({ date }: { date: string }) {
  const t = useT();
  const w = t.where;
  return (
    <div className="delhi-day">
      <Parliament />
      <span>{w.delhiDay}</span>
      <AskForm action={removeDelhiDay} ask={t.ask.remove} about={w.delhiDay} values={{ day: date }} label={w.delhiRemove} className="icon-btn is-remove press">
        <Icon name="remove" />
      </AskForm>
    </div>
  );
}

/**
 * One picture that adds the sittings of the house (owner, 26 Dec 2026): the days, from when to
 * when, and whether messages to the member wait meanwhile. One programme for each day.
 */
export function SittingAdd({ house, date, start = false, show = false }: { house: House; date: string; /** Opened at once. */ start?: boolean; /** Goes to the calendar afterwards. */ show?: boolean }) {
  const t = useT();
  const w = t.where;
  const [open, setOpen] = useState(start);
  // The days as they are chosen, so that each can be given hours of its own.
  const [span, setSpan] = useState({ from: date, until: date, weekdays: true });
  const chosen = (e: FormEvent<HTMLDivElement>) => {
    const f = e.target as HTMLInputElement;
    if (f.name === "from" || f.name === "until") setSpan((s) => ({ ...s, [f.name]: f.value }));
    if (f.name === "weekdays") setSpan((s) => ({ ...s, weekdays: f.checked }));
  };
  const openSheet = () => {
    setSpan({ from: date, until: date, weekdays: true });
    setOpen(true);
  };
  const name = house === "assembly" ? w.assemblyAdd : w.delhiMark;
  const Building = house === "assembly" ? Assembly : Parliament;
  return (
    <>
      <button type="button" className="delhi-add press" onClick={openSheet}>
        <Building />
        {name}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={name}>
        {open ? (
        <>
        <h2 className="sheet-title sitting-title">
          <Building />
          {name}
        </h2>
        <ActionForm action={addSittingDays} submit={w.delhiSave} working={w.saving} keep anyway={t.prog.anyway}>
          <input type="hidden" name="house" value={house} />
          {show ? <input type="hidden" name="show" value="1" /> : null}
          <div className="sitting-days" onChange={chosen}>
          <div className="two">
            <Field label={w.fromDay} htmlFor="from">
              <TextInput name="from" type="date" defaultValue={date} required />
            </Field>
            <Field label={w.untilDay} htmlFor="until">
              <TextInput name="until" type="date" defaultValue={date} required />
            </Field>
          </div>
          <div className="two">
            <Field label={w.begins} htmlFor="time">
              <TimeField name="time" value={house === "assembly" ? "09:00" : "11:00"} required />
            </Field>
            <Field label={w.ends} htmlFor="end">
              <TimeField name="end" value={house === "assembly" ? "13:30" : "18:00"} required />
            </Field>
          </div>
          <label className="fs-check">
            <input type="checkbox" name="weekdays" value="1" defaultChecked />
            <span>{w.weekdays}</span>
          </label>
          </div>
          <OwnHours days={sittingDays(span.from, span.until, span.weekdays)} />
          {house === "parliament" ? (
            <fieldset className="kind-chips">
              <legend>{t.ticket.ask}</legend>
              {(["", "flight", "train", "car"] as const).map((m) => (
                <label key={m} className="kind-chip">
                  <input type="radio" name="go" value={m} defaultChecked={!m} />
                  {m ? t.trip.modes[m] : t.ticket.askLater}
                </label>
              ))}
              <small className="note">{t.ticket.askHint}</small>
            </fieldset>
          ) : null}
          <QuietCheck on />
        </ActionForm>
        </>
        ) : null}
      </Sheet>
    </>
  );
}

/** Days of the session with hours of their own; every other day keeps the usual ones (owner, 26 Dec 2026). */
function OwnHours({ days }: { days: string[] }) {
  const t = useT();
  const w = t.where;
  const [own, setOwn] = useState<Own>({});
  if (days.length < 2) return null;
  const words = (d: string) => dayWords(t, d);
  return (
    <details className="trip-fold own-hours">
      <summary>{w.ownHours}</summary>
      <p className="note">{w.ownHoursHint}</p>
      {days.map((d) =>
        own[d] ? (
          <div key={d} className="own-day" role="group" aria-label={words(d)}>
            <div className="own-day-head">
              <b>{words(d)}</b>
              <button type="button" className="icon-btn press" aria-label={fmt(w.usualAgain, { day: words(d) })} onClick={() => setOwn(({ [d]: _, ...rest }) => rest)}>
                <Icon name="close" />
              </button>
            </div>
            <DayHours day={d} own={own[d]} />
          </div>
        ) : (
          <button
            key={d}
            type="button"
            className="own-day is-usual press"
            onClick={(e) => {
              const form = new FormData(e.currentTarget.form!);
              setOwn((all) => ({ ...all, [d]: { time: String(form.get("time") ?? ""), end: String(form.get("end") ?? "") } }));
            }}
          >
            <span>
              <b>{words(d)}</b>
              <small>{w.usualHours}</small>
            </span>
            <Icon name="edit" />
          </button>
        ),
      )}
    </details>
  );
}

type Own = Record<string, { time: string; end: string }>;

/** The whole session changed at once: its days, their hours, and which of them there is no sitting (owner, 26 Dec 2026). */
export function SessionEdit({ house, days, digest }: { house: House; days: SessionDay[]; digest: string }) {
  const [open, setOpen] = useState(false);
  const w = useT().where;
  return (
    <>
      <button type="button" className="delhi-add press" onClick={() => setOpen(true)}>
        <Icon name="edit" />
        {w.session}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.session}>
        {open ? <SessionForm house={house} days={days} digest={digest} /> : null}
      </Sheet>
    </>
  );
}

function SessionForm({ house, days, digest }: { house: House; days: SessionDay[]; digest: string }) {
  const t = useT();
  const w = t.where;
  const [start] = useState(() => sessionStart(days));
  const [span, setSpan] = useState({ from: start.from, until: start.until, weekdays: start.weekdays });
  const [own, setOwn] = useState<Own>(start.own);
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set(start.off));
  const was = new Map(days.map((d) => [d.date, d]));
  const Building = house === "assembly" ? Assembly : Parliament;
  const tick = (d: string, on: boolean) =>
    setOff((s) => {
      const next = new Set(s);
      if (on) next.delete(d);
      else next.add(d);
      return next;
    });
  return (
    <>
      <h2 className="sheet-title sitting-title">
        <Building />
        {w.session}
      </h2>
      <ActionForm action={editSession} submit={w.sessionSave} working={w.saving} keep anyway={t.prog.anywayEdit}>
        <input type="hidden" name="house" value={house} />
        <input type="hidden" name="id" value={days[0].id} />
        <input type="hidden" name="digest" value={digest} />
        <input type="hidden" name="quietWas" value={start.quiet ? "1" : ""} />
        <div className="two">
          <Field label={w.fromDay} htmlFor="from">
            <TextInput name="from" type="date" defaultValue={start.from} required onChange={(e) => setSpan({ ...span, from: e.target.value })} />
          </Field>
          <Field label={w.untilDay} htmlFor="until">
            <TextInput name="until" type="date" defaultValue={start.until} required onChange={(e) => setSpan({ ...span, until: e.target.value })} />
          </Field>
        </div>
        <div className="two">
          <Field label={w.begins} htmlFor="time">
            <TimeField name="time" value={start.time} required />
          </Field>
          <Field label={w.ends} htmlFor="end">
            <TimeField name="end" value={start.end} required />
          </Field>
        </div>
        <label className="fs-check">
          <input type="checkbox" checked={span.weekdays} onChange={(e) => setSpan({ ...span, weekdays: e.target.checked })} />
          <span>{w.weekdays}</span>
        </label>
        <fieldset className="session-days">
          <legend>{w.sessionDays}</legend>
          <p className="note">{w.sessionHint}</p>
          {sittingDays(span.from, span.until, span.weekdays).map((d) => {
            const words = dayWords(t, d);
            const on = !off.has(d);
            const day = was.get(d);
            if (day?.began)
              return (
                <div key={d} className="session-day is-begun">
                  <span>
                    <b>{words}</b>
                    <small>{w.begun}</small>
                  </span>
                </div>
              );
            return (
              <div key={d} className="session-day">
                <label className="fs-check">
                  <input type="checkbox" name="sits" value={d} checked={on} aria-label={fmt(w.sitsOn, { day: words })} onChange={(e) => tick(d, e.target.checked)} />
                  <span>
                    <b>{words}</b>
                    <small>{[on ? (own[d] ? `${clockWords(own[d].time)} – ${clockWords(own[d].end)}` : w.usualHours) : w.noSitting, day?.ticket ? w.hasTicket : null].filter(Boolean).join(" · ")}</small>
                  </span>
                </label>
                {on && !own[d] ? (
                  <button type="button" className="icon-btn press" aria-label={fmt(w.ownTime, { day: words })} onClick={(e) => { const f = new FormData(e.currentTarget.form!); setOwn((all) => ({ ...all, [d]: { time: String(f.get("time") ?? ""), end: String(f.get("end") ?? "") } })); }}>
                    <Icon name="edit" />
                  </button>
                ) : null}
                {on && own[d] ? (
                  <button type="button" className="icon-btn press" aria-label={fmt(w.usualAgain, { day: words })} onClick={() => setOwn((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== d)))}>
                    <Icon name="close" />
                  </button>
                ) : null}
                {on && own[d] ? <DayHours day={d} own={own[d]} /> : null}
              </div>
            );
          })}
        </fieldset>
        <QuietCheck on={start.quiet} />
      </ActionForm>
    </>
  );
}

const dayWords = (t: ReturnType<typeof useT>, d: string) => `${dmy(d)} · ${t.days[new Date(`${d}T00:00:00Z`).getUTCDay()]}`;

function DayHours({ day, own }: { day: string; own: { time: string; end: string } }) {
  const w = useT().where;
  return (
    <div className="two">
      <Field label={w.begins} htmlFor={`time-${day}`}>
        <TimeField name={`time-${day}`} value={own.time} required />
      </Field>
      <Field label={w.ends} htmlFor={`end-${day}`}>
        <TimeField name={`end-${day}`} value={own.end} required />
      </Field>
    </div>
  );
}

/** The member's own messages wait until the sitting is over; the office gets its own. */
export function QuietCheck({ on }: { on: boolean }) {
  const w = useT().where;
  return (
    <label className="fs-check">
      <input type="checkbox" name="quiet" value="1" defaultChecked={on} />
      <span>
        {w.quiet}
        <small>{w.quietNote}</small>
      </span>
    </label>
  );
}
