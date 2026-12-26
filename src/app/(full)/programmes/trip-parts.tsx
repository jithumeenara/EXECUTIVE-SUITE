"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import type { ActionState } from "@/lib/action-result";
import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, QuickForm } from "@/components/form";
import { TimeField } from "@/components/time-field";
import { Sheet } from "@/components/ui/sheet";
import { MarkButton } from "@/components/when-ask";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { BaseKind } from "@/lib/stay-rules";
import type { PersonRole } from "@/lib/trip-rules";
import { markTrip, saveTrip, saveTripTimes, undoTripMark } from "./trip-actions";

interface Person {
  id: string;
  name: string;
  role: PersonRole;
}

/** "stay", "other", or the id of a home or office. */
type Start = string;

export interface TripCardProps {
  programmeId: string;
  version: number;
  first: boolean;
  driverId: string | null;
  vehicleId: string | null;
  people: string[];
  ownKm: number | null;
  ownMinutes: number | null;
  fromPlace: string | null;
  /** Where the night before was spent, in words; null when it is not known. */
  stay: string | null;
  /** That place, when it is a home or office. */
  stayBase: string | null;
  /** The answer saved now to "where does the day start". */
  start: Start;
  bases: { id: string; kind: BaseKind; label: string }[];
  /** How many programmes later that day follow a change here. */
  later: number;
  /** The card's two lines, worded on the server. */
  head: string;
  sub: string;
  choices: { drivers: Person[]; vehicles: { id: string; name: string; driverId: string | null }[]; people: Person[] };
}

/** The driver + vehicle card with "മാറ്റുക", and the one sheet for all of it (app-19). */
export function TripCard(props: TripCardProps) {
  const t = useT();
  const w = t.trip;
  const [open, setOpen] = useState(false);
  // The sheet closes once the server has saved it.
  const [state, run, pending] = useActionState(async (prev: ActionState, form: FormData) => {
    const r = await saveTrip(prev, form);
    if (r.ok) setOpen(false);
    return r;
  }, null);
  const [driver, setDriver] = useState(props.driverId ?? "");
  const [vehicle, setVehicle] = useState(props.vehicleId ?? "");
  const [along, setAlong] = useState<string[]>(props.people);
  const [start, setStart] = useState<Start>(props.start);
  const empty = props.choices.drivers.length === 0 && props.choices.vehicles.length === 0 && props.choices.people.length === 0;

  // Open again with what is saved now, not with what was ticked last time.
  const show = () => {
    setDriver(props.driverId ?? "");
    setVehicle(props.vehicleId ?? "");
    setAlong(props.people);
    setStart(props.start);
    setOpen(true);
  };
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  const pickVehicle = (id: string) => {
    setVehicle(id);
    // The vehicle's usual driver is offered when no driver is chosen yet.
    const usual = props.choices.vehicles.find((v) => v.id === id)?.driverId;
    if (!driver && usual && props.choices.drivers.some((d) => d.id === usual)) setDriver(usual);
  };
  // The night's place first; then the homes and offices, but not that one again.
  const starts: [Start, string][] = [
    ["stay", props.stay ? fmt(w.startStay, { place: props.stay }) : w.startStayUnknown],
    ...props.bases.filter((b) => b.id !== props.stayBase).map((b): [Start, string] => [b.id, b.label || t.stay.kinds[b.kind]]),
    ["other", w.startOther],
  ];
  // Home was chosen here and the night was at home too: the same answer.
  const startNow: Start = starts.some(([k]) => k === start) ? start : "stay";
  const alongChoices = props.choices.people.filter((p) => p.id !== driver);

  return (
    <>
      <button type="button" className="trip-card press" onClick={show} aria-label={w.changeLabel}>
        <span>
          <b>{props.head}</b>
          <small>{props.sub}</small>
        </span>
        <i className="icon-btn" title={w.change}>
          <Icon name="edit" />
        </i>
      </button>
      {state && state.ok && state.say ? (
        <p className="form-answer is-ok" role="status">
          {t.refusals[state.say]}
        </p>
      ) : null}
      <Sheet open={open} onClose={() => setOpen(false)} label={w.sheetTitle}>
        <h2 className="sheet-title">{w.sheetTitle}</h2>
        {empty ? (
          <p className="note">
            {w.noPeople}{" "}
            <Link href="/settings/people" className="inline-link">
              {w.addPeople}
            </Link>
          </p>
        ) : null}
        <form className="form trip-form" onSubmit={onSubmit} aria-busy={pending || undefined} noValidate>
          <input type="hidden" name="programmeId" value={props.programmeId} />
          <input type="hidden" name="version" value={props.version} />
          <input type="hidden" name="fromWas" value={props.fromPlace ?? ""} />

          {props.first ? (
            <fieldset className="kind-chips trip-chips">
              <legend>{w.startAsk}</legend>
              {starts.map(([k, label]) => (
                <label key={k} className="kind-chip">
                  <input type="radio" name="start" value={k} checked={startNow === k} onChange={() => setStart(k)} />
                  {label}
                </label>
              ))}
              {startNow === "other" ? (
                <div className="field trip-start">
                  <label htmlFor="trip-from">{w.from}</label>
                  <input id="trip-from" name="from" className="input" maxLength={300} defaultValue={props.fromPlace ?? ""} aria-describedby="trip-from-hint" aria-invalid={(!state?.ok && state?.fields?.includes("from")) || undefined} />
                  <small className="field-hint" id="trip-from-hint">
                    {w.fromHint}
                  </small>
                </div>
              ) : null}
            </fieldset>
          ) : null}

          <fieldset className="kind-chips trip-chips">
            <legend>{w.driver}</legend>
            {props.choices.drivers.map((d) => (
              <label key={d.id} className="kind-chip">
                <input type="radio" name="driver" value={d.id} checked={driver === d.id} onChange={() => setDriver(d.id)} />
                {d.name}
              </label>
            ))}
            <label className="kind-chip">
              <input type="radio" name="driver" value="" checked={driver === ""} onChange={() => setDriver("")} />
              {w.none}
            </label>
          </fieldset>

          <fieldset className="kind-chips trip-chips">
            <legend>{w.vehicle}</legend>
            {props.choices.vehicles.map((v) => (
              <label key={v.id} className="kind-chip">
                <input type="radio" name="vehicle" value={v.id} checked={vehicle === v.id} onChange={() => pickVehicle(v.id)} />
                {v.name}
              </label>
            ))}
            <label className="kind-chip">
              <input type="radio" name="vehicle" value="" checked={vehicle === ""} onChange={() => setVehicle("")} />
              {w.none}
            </label>
          </fieldset>

          {alongChoices.length ? (
            <fieldset className="kind-chips trip-chips">
              <legend>{w.peopleAlong}</legend>
              {alongChoices.map((p) => (
                <label key={p.id} className="kind-chip">
                  <input
                    type="checkbox"
                    name="people"
                    value={p.id}
                    checked={along.includes(p.id)}
                    onChange={(e) => setAlong((was) => (e.target.checked ? [...was, p.id] : was.filter((x) => x !== p.id)))}
                  />
                  {p.name}
                </label>
              ))}
            </fieldset>
          ) : null}

          <details className="trip-fold" open={props.ownKm !== null || props.ownMinutes !== null || undefined}>
            <summary>{w.ownFold}</summary>
            <p className="note">{w.ownHint}</p>
            <div className="two">
              <div className="field">
                <label htmlFor="trip-km">{w.km}</label>
                <input id="trip-km" name="km" className="input" inputMode="numeric" pattern="[0-9]*" maxLength={4} defaultValue={props.ownKm ?? ""} aria-invalid={(!state?.ok && state?.fields?.includes("km")) || undefined} />
              </div>
              <div className="field">
                <label htmlFor="trip-min">{w.minutes}</label>
                <input id="trip-min" name="minutes" className="input" inputMode="numeric" pattern="[0-9]*" maxLength={4} defaultValue={props.ownMinutes ?? ""} aria-invalid={(!state?.ok && state?.fields?.includes("minutes")) || undefined} />
              </div>
            </div>
          </details>

          {props.later > 0 ? (
            <label className="fs-check">
              <input type="checkbox" name="only" value="1" />
              <span>
                {w.onlyThis}
                <small>{fmt(w.onlyThisHint, { n: props.later })}</small>
              </span>
            </label>
          ) : null}

          {state && !state.ok ? (
            <p className="form-answer is-error" role="alert">
              {t.refusals[state.say]}
            </p>
          ) : null}
          <button type="submit" className="btn-big btn-pri" disabled={pending}>
            {pending ? w.saving : w.ok}
          </button>
        </form>
      </Sheet>
    </>
  );
}

/** പുറപ്പെട്ടു, then എത്തി (also alone, when nobody marked the leaving); the last mark can be taken back, and every time given by hand. */
export function TripMark({ programmeId, version, step, leftAt, undo, times, begun, open: first = false }: { programmeId: string; version: number; step: "left" | "arrived" | null; leftAt: string | null; undo: "left" | "arrived" | null; times: { left: string; arrived: string; over: string }; begun: boolean; /** The sheet with the times is open at once. */ open?: boolean }) {
  const w = useT().trip;
  const [open, setOpen] = useState(first);
  return (
    <div className="trip-mark">
      {step ? (
        <MarkButton action={markTrip} values={{ programmeId, step }} className="btn-big btn-sec trip-go">
          {step === "left" ? w.leftBtn : w.arrivedBtn}
          {step === "arrived" && leftAt ? <small> ({fmt(w.leftSince, { time: leftAt })})</small> : null}
        </MarkButton>
      ) : null}
      {step === "left" ? (
        <MarkButton action={markTrip} values={{ programmeId, step: "arrived" }} className="btn-big btn-sec trip-go is-second">
          {w.arrivedNow}
        </MarkButton>
      ) : null}
      <button type="button" className="trip-undo" onClick={() => setOpen(true)}>
        {w.timesOpen}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.timesTitle}>
        {open ? (
          <ActionForm action={saveTripTimes} submit={w.ok} working={w.saving}>
            <h2 className="sheet-title">{w.timesTitle}</h2>
            <p className="note">{w.timesHint}</p>
            <input type="hidden" name="programmeId" value={programmeId} />
            <input type="hidden" name="version" value={version} />
            <input type="hidden" name="overWas" value={times.over} />
            <Field label={w.timeLeft} htmlFor="left">
              <TimeField name="left" value={times.left} />
            </Field>
            <Field label={w.timeArrived} htmlFor="arrived">
              <TimeField name="arrived" value={times.arrived} />
            </Field>
            {begun ? (
              <Field label={w.timeOver} htmlFor="over">
                <TimeField name="over" value={times.over} />
              </Field>
            ) : (
              <input type="hidden" name="over" value={times.over} />
            )}
          </ActionForm>
        ) : null}
      </Sheet>
      {undo ? (
        <QuickForm action={undoTripMark} values={{ programmeId, version: String(version), what: undo }} className="trip-undo">
          {w.undo}
        </QuickForm>
      ) : null}
    </div>
  );
}
