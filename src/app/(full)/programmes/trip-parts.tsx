"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import type { ActionState } from "@/lib/action-result";
import { Icon } from "@/components/ui/icons";
import { QuickForm } from "@/components/form";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { PersonRole } from "@/lib/trip-rules";
import { markTrip, saveTrip, undoTripMark } from "./trip-actions";

interface Person {
  id: string;
  name: string;
  role: PersonRole;
}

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
  /** Where the day starts when no place is written here. */
  start: string | null;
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
  const empty = props.choices.drivers.length === 0 && props.choices.vehicles.length === 0 && props.choices.people.length === 0;

  // Open again with what is saved now, not with what was ticked last time.
  const show = () => {
    setDriver(props.driverId ?? "");
    setVehicle(props.vehicleId ?? "");
    setAlong(props.people);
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
            {props.first ? (
              <div className="field">
                <label htmlFor="trip-from">{w.from}</label>
                <input id="trip-from" name="from" className="input" maxLength={300} defaultValue={props.fromPlace ?? ""} placeholder={props.start ?? undefined} aria-describedby="trip-from-hint" aria-invalid={(!state?.ok && state?.fields?.includes("from")) || undefined} />
                <small className="field-hint" id="trip-from-hint">
                  {w.fromHint}
                </small>
              </div>
            ) : (
              <input type="hidden" name="from" value={props.fromPlace ?? ""} />
            )}
          </details>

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

/** പുറപ്പെട്ടു, then എത്തി; the last mark can be taken back once. */
export function TripMark({ programmeId, version, step, leftAt, undo }: { programmeId: string; version: number; step: "left" | "arrived" | null; leftAt: string | null; undo: "left" | "arrived" | null }) {
  const w = useT().trip;
  return (
    <div className="trip-mark">
      {step ? (
        <QuickForm action={markTrip} values={{ programmeId, step }} className="btn-big btn-sec trip-go">
          {step === "left" ? w.leftBtn : w.arrivedBtn}
          {step === "arrived" && leftAt ? <small> ({fmt(w.leftSince, { time: leftAt })})</small> : null}
        </QuickForm>
      ) : null}
      {undo ? (
        <QuickForm action={undoTripMark} values={{ programmeId, version: String(version), what: undo }} className="trip-undo">
          {w.undo}
        </QuickForm>
      ) : null}
    </div>
  );
}
