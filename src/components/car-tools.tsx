"use client";

import Link from "next/link";
import { startTransition, useState, type ReactNode } from "react";
import { saveCar, stopCar } from "@/app/(full)/programmes/car-actions";
import { saveAlong } from "@/app/(full)/programmes/trip-actions";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { Icon, type IconName } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import type { ActionState } from "@/lib/action-result";
import { STAND_IN_DAYS, WORDS_MAX } from "@/lib/car-form";
import { addDaysKey } from "@/lib/time";
import type { CarSheetData } from "@/server/car-choices";
import type { AlongSheet } from "@/server/trips";

// The two small pictures: the car (with its driver), and the people going along (UPDATE9). In the row
// "the day starts from" they are for the day, on a programme's page from there on or only there.

/** A round picture, or with `text` a chip that says what is chosen. */
function Tool({ icon, label, text, onClick }: { icon: IconName; label: string; text?: string; onClick: () => void }) {
  return (
    <button type="button" className={text === undefined ? "icon-btn press" : "car-chip press"} aria-label={text === undefined ? label : `${label}: ${text}`} title={label} aria-haspopup="dialog" onClick={onClick}>
      <Icon name={icon} />
      {text === undefined ? null : <span>{text}</span>}
    </button>
  );
}

/** One choice of several, as chips. */
function Chips({ legend, name, value, options, onChange }: { legend: string; name?: string; value: string; options: [string, ReactNode][]; onChange: (v: string) => void }) {
  return (
    <fieldset className="kind-chips trip-chips">
      <legend>{legend}</legend>
      {options.map(([k, label]) => (
        <label key={k} className="kind-chip">
          <input type="radio" name={name ?? "which"} value={k} checked={value === k} onChange={() => onChange(k)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/** As it was when the sheet opened: what somebody else saves meanwhile makes this one stale, it is never overwritten unseen. */
function CarForm({ data, onDone }: { data: CarSheetData; onDone: () => void }) {
  const [d] = useState(data);
  const t = useT();
  const w = t.car;
  const start = !d.chosen ? "usual" : d.now.kind !== "list" ? d.now.kind : d.now.vehicleId ? `v:${d.now.vehicleId}` : "driver";
  const [which, setWhich] = useState(start);
  const [driver, setDriver] = useState(d.now.driverId ?? "");
  const [picked, setPicked] = useState(false);
  const [span, setSpan] = useState(d.programmeId ? (d.alone ? "only" : "on") : "today");
  const vehicle = which.startsWith("v:") ? which.slice(2) : "";
  const list = vehicle !== "" || which === "driver";
  const pick = (k: string) => {
    setWhich(k);
    // The driver who usually drives that car, until somebody was chosen by hand.
    const usual = d.vehicles.find((v) => `v:${v.id}` === k)?.driverId;
    if (!picked && k.startsWith("v:")) setDriver(usual && d.drivers.some((x) => x.id === usual) ? usual : "");
  };
  const usual = d.usual && [d.usual.vehicle, d.usual.driver].filter(Boolean).join(", ");
  const send = async (prev: ActionState, form: FormData) => {
    const r = await saveCar(prev, form);
    // Together with the page's new data: opened again at once it shows what was saved.
    if (r.ok) startTransition(onDone);
    return r;
  };
  return (
    <>
      <p className="note">{d.alone ? w.onlyNote : d.away ? w.awayNote : d.programmeId ? null : w.dayNote}</p>
      {d.standIn ? (
        <div className="car-standin">
          <p>{fmt(w.standIn, { date: dmy(d.standIn.until) })}</p>
          <QuickForm action={stopCar} values={{ id: d.standIn.id, day: d.day }} className="btn-big btn-sec">
            {w.stop}
          </QuickForm>
        </div>
      ) : null}
      <ActionForm action={send} submit={w.save} working={t.trip.saving} keep className="trip-form">
        {d.programmeId ? <input type="hidden" name="programmeId" value={d.programmeId} /> : <input type="hidden" name="day" value={d.day} />}
        <input type="hidden" name="version" value={d.version} />
        <input type="hidden" name="kind" value={list ? "list" : which} />
        <input type="hidden" name="vehicle" value={vehicle} />
        <Chips
          legend={w.which}
          value={which}
          onChange={pick}
          options={[
            ["usual", d.away ? w.ticket : usual ? `${w.usual}: ${usual}` : w.usual],
            ...d.vehicles.map((v): [string, string] => [`v:${v.id}`, v.name]),
            ...(d.drivers.length ? ([["driver", t.trip.driver]] as [string, string][]) : []),
            ["other", w.other],
            ["none", w.none],
          ]}
        />
        {list ? (
          <Chips
            legend={w.driverAsk}
            name="driver"
            value={driver}
            onChange={(k) => {
              setPicked(true);
              setDriver(k);
            }}
            options={[...d.drivers.map((x): [string, string] => [x.id, x.name]), ["", w.noDriver]]}
          />
        ) : null}
        {which === "other" ? (
          <Field label={w.otherWhose} htmlFor="words" hint={w.otherHint}>
            <TextInput name="words" defaultValue={d.now.words ?? ""} maxLength={WORDS_MAX} autoComplete="off" hint />
          </Field>
        ) : null}
        {d.alone ? <input type="hidden" name="span" value="only" /> : null}
        {!d.alone && (d.programmeId || !d.away) ? <Chips legend={w.spanAsk} name="span" value={span} onChange={setSpan} options={d.programmeId ? [["on", w.fromOn], ["only", w.only]] : [["today", w.today], ["until", w.until]]} /> : null}
        {span === "until" ? (
          <Field label={w.untilDay} htmlFor="until">
            <TextInput name="until" type="date" defaultValue={addDaysKey(d.day, 1)} min={d.day} max={addDaysKey(d.day, STAND_IN_DAYS)} required />
          </Field>
        ) : null}
      </ActionForm>
      {d.drivers.length || d.vehicles.length ? null : <NoPeople />}
    </>
  );
}

function NoPeople() {
  const w = useT().trip;
  return (
    <p className="note">
      {w.noPeople}{" "}
      <Link href="/settings/people" className="inline-link">
        {w.addPeople}
      </Link>
    </p>
  );
}

/** The car and its driver. */
export function CarTool({ data, text }: { data: CarSheetData; text?: string }) {
  const w = useT().car;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tool icon="car" label={w.edit} text={text} onClick={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} label={w.title}>
        <h2 className="sheet-title">{w.title}</h2>
        {open ? <CarForm data={data} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </>
  );
}

/** The same for the people: as they were when the sheet opened. */
function AlongForm({ data, onDone }: { data: AlongSheet; onDone: () => void }) {
  const t = useT();
  const w = t.trip;
  const [d] = useState(data);
  const send = async (prev: ActionState, form: FormData) => {
    const r = await saveAlong(prev, form);
    if (r.ok) startTransition(onDone);
    return r;
  };
  return (
    <ActionForm action={send} submit={w.ok} working={w.saving} keep className="trip-form">
      <input type="hidden" name="programmeId" value={d.programmeId} />
      <input type="hidden" name="was" value={d.people.join()} />
      {d.wholeDay ? <p className="note">{t.car.dayPeople}</p> : null}
      <fieldset className="kind-chips trip-chips">
        <legend className="sr-only">{w.peopleAlong}</legend>
        {d.choices.map((p) => (
          <label key={p.id} className="kind-chip">
            <input type="checkbox" name="people" value={p.id} defaultChecked={d.people.includes(p.id)} />
            {p.name}
          </label>
        ))}
      </fieldset>
      {d.later > 0 ? (
        <label className="fs-check">
          <input type="checkbox" name="only" value="1" />
          <span>
            {w.onlyThis}
            <small>{fmt(w.onlyThisHint, { n: d.later })}</small>
          </span>
        </label>
      ) : null}
    </ActionForm>
  );
}

/** Who goes along. */
export function AlongTool({ data, text }: { data: AlongSheet; text?: string }) {
  const t = useT();
  const w = t.trip;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tool icon="people" label={t.car.editPeople} text={text} onClick={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} label={w.peopleAlong}>
        <h2 className="sheet-title">{w.peopleAlong}</h2>
        {!open ? null : data.choices.length ? <AlongForm data={data} onDone={() => setOpen(false)} /> : <NoPeople />}
      </Sheet>
    </>
  );
}
