"use client";

import { fmt } from "@/i18n/format";
import { useState, type FormEvent } from "react";
import { dropTicketFile, cancelTicket, markTicket, removeTicket, restoreTicket, retimeTicket, saveRide, saveTicket, undoTicket } from "@/app/(full)/tickets/actions";
import { FilePick, withFile } from "@/components/file-pick";
import { ActionForm, AskForm, Field, QuickForm, TextInput } from "@/components/form";
import { TimeField } from "@/components/time-field";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useLocale, useT } from "@/i18n/client";
import { RIDE_BY, type LegStep, type RideBy } from "@/lib/journey-rules";
import { STATIONS } from "@/lib/stations";
import { LEG_MODES, type PersonRole } from "@/lib/trip-rules";

/** "YYYY-MM-DDTHH:MM" (IST) in its two parts. */
const day = (v: string) => v.slice(0, 10);
const clock = (v: string) => v.slice(11, 16);
const plusDays = (d: string, n: number) => (/^\d{4}-\d\d-\d\d$/.test(d) ? new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10) : d);
const between = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export interface TicketValues {
  id: string;
  version: number;
  mode: string;
  from: string;
  to: string;
  departs: string;
  arrives: string;
  carrier: string;
  ticket: string;
  note: string;
  hasFile: boolean;
}

/** A flight, train or other part of a journey: adding one (no `ticket`) or changing it, in one sheet. */
export function TicketSheet({ programmeId, ticket, start, label, more, icon = false, opened = false }: { programmeId?: string; ticket?: TicketValues; /** What a new one begins with. */ start?: { mode: string; from: string; to: string; day: string }; label: string; /** One is there already: a small line in place of the button. */ more?: string; icon?: boolean; opened?: boolean }) {
  const t = useT();
  const w = t.ticket;
  const locale = useLocale();
  const [open, setOpen] = useState(opened);
  const [mode, setMode] = useState(ticket?.mode ?? start?.mode ?? "flight");
  const first = ticket ? day(ticket.departs) : (start?.day ?? "");
  const [on, setOn] = useState(first);
  const [until, setUntil] = useState(ticket ? day(ticket.arrives) : first);
  const long = mode === "flight" || mode === "train";
  // The day it arrives moves along with the day it leaves.
  const move = (d: string) => {
    if (/^\d{4}-\d\d-\d\d$/.test(d) && /^\d{4}-\d\d-\d\d$/.test(on) && /^\d{4}-\d\d-\d\d$/.test(until)) setUntil(plusDays(d, Math.max(0, between(on, until))));
    setOn(d);
  };
  return (
    <>
      <button type="button" className={icon ? "icon-btn press" : more ? "trip-undo press" : "btn-big btn-sec"} aria-label={icon ? label : undefined} title={icon ? label : undefined} onClick={() => setOpen(true)}>
        {more ? null : <Icon name={icon ? "edit" : "add"} />}
        {icon ? null : (more ?? label)}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={label}>
        <h2 className="sheet-title">{ticket ? w.one : label}</h2>
        {open ? (
          <ActionForm action={withFile(saveTicket)} submit={w.save} working={w.saving} keep className="ticket-form">
            {ticket ? (
              <>
                <input type="hidden" name="legId" value={ticket.id} />
                <input type="hidden" name="version" value={ticket.version} />
              </>
            ) : (
              <input type="hidden" name="programmeId" value={programmeId} />
            )}
            <fieldset className="kind-chips" onChange={(e: FormEvent<HTMLFieldSetElement>) => setMode((e.target as HTMLInputElement).value)}>
              <legend>{w.how}</legend>
              {LEG_MODES.map((m) => (
                <label key={m} className="kind-chip">
                  <input type="radio" name="mode" value={m} defaultChecked={mode === m} />
                  {t.trip.modes[m]}
                </label>
              ))}
            </fieldset>
            <div className="two">
              <Field label={w.from} htmlFor="from">
                <TextInput name="from" maxLength={120} autoComplete="off" list={long ? "stations" : undefined} placeholder={long ? w.stationHint : undefined} defaultValue={ticket?.from ?? start?.from} required />
              </Field>
              <Field label={w.to} htmlFor="to">
                <TextInput name="to" maxLength={120} autoComplete="off" list={long ? "stations" : undefined} placeholder={long ? w.stationHint : undefined} defaultValue={ticket?.to ?? start?.to} required />
              </Field>
            </div>
            <datalist id="stations">
              {STATIONS.filter((s) => s.kind === mode).map((s) => (
                <option key={s.code} value={s[locale]}>
                  {s.code}
                </option>
              ))}
            </datalist>
            <details className="trip-fold">
              <summary>{w.mapFold}</summary>
              <Field label={w.fromLink} htmlFor="fromLink">
                <TextInput name="fromLink" maxLength={2000} autoComplete="off" inputMode="url" />
              </Field>
              <Field label={w.toLink} htmlFor="toLink">
                <TextInput name="toLink" maxLength={2000} autoComplete="off" inputMode="url" />
              </Field>
            </details>
            <div className="two">
              <Field label={w.leavesOn} htmlFor="departsOn">
                <TextInput name="departsOn" type="date" value={on} onChange={(e) => move(e.target.value)} required />
              </Field>
              <Field label={w.leavesAt} htmlFor="departs">
                <TimeField name="departs" value={ticket ? clock(ticket.departs) : ""} required />
              </Field>
            </div>
            <div className="two">
              <Field label={w.arrivesOn} htmlFor="arrivesOn">
                <TextInput name="arrivesOn" type="date" value={until} min={on} onChange={(e) => setUntil(e.target.value)} required />
              </Field>
              <Field label={w.arrivesAt} htmlFor="arrives">
                <TimeField name="arrives" value={ticket ? clock(ticket.arrives) : ""} required />
              </Field>
            </div>
            {long ? (
              <>
                <Field label={w.number} htmlFor="carrier">
                  <TextInput name="carrier" maxLength={80} autoComplete="off" placeholder={mode === "flight" ? "6E 2131" : "12625"} defaultValue={ticket?.carrier} />
                </Field>
                <Field label={w.pnr} htmlFor="ticket">
                  <TextInput name="ticket" maxLength={60} autoComplete="off" defaultValue={ticket?.ticket} />
                </Field>
                <Field label={w.file} htmlFor="file" hint={w.fileHint}>
                  <FilePick prompt={ticket?.hasFile ? t.filePick.change : t.filePick.choose} accept="application/pdf,image/jpeg,image/png,image/webp" describedBy="file-hint" />
                </Field>
              </>
            ) : null}
            <Field label={t.trip.legNote} htmlFor="note">
              <textarea id="note" name="note" className="input" rows={2} maxLength={500} defaultValue={ticket?.note} />
            </Field>
          </ActionForm>
        ) : null}
      </Sheet>
    </>
  );
}

/** Got on, landed, a new time, called off: what can be said about it now. */
export function TicketMarks({ id, version, mode, step, marked, off, over, departs, arrives }: { id: string; version: number; mode: string; step: LegStep | null; marked: boolean; off: boolean; /** Landed: only "undo" is left. */ over: boolean; departs: string; arrives: string }) {
  const t = useT();
  const w = t.ticket;
  const [open, setOpen] = useState(false);
  const it = { id, version: String(version) };
  if (off)
    return (
      <QuickForm action={restoreTicket} values={it} className="btn-big btn-sec">
        {w.restore}
      </QuickForm>
    );
  const word = step === "boarded" ? w.markBoarded : mode === "flight" ? w.markLanded : w.markArrived;
  return (
    <div className="ticket-marks">
      {step ? (
        <QuickForm action={markTicket} values={{ ...it, step }} className="btn-big btn-sec">
          <Icon name="check" /> {word}
        </QuickForm>
      ) : null}
      {marked ? (
        <QuickForm action={undoTicket} values={it} className="trip-undo press">
          {w.undo}
        </QuickForm>
      ) : null}
      {over ? null : (
        <div className="two">
          <button type="button" className="btn-big btn-sec" onClick={() => setOpen(true)}>
            <Icon name="clock" /> {w.newTime}
          </button>
          <AskForm action={cancelTicket} values={it} ask={w.cancelAsk} className="btn-big btn-sec is-off">
            <Icon name="close" /> {w.cancel}
          </AskForm>
        </div>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} label={w.newTime}>
        <h2 className="sheet-title">{w.newTimeTitle}</h2>
        {open ? (
          <ActionForm action={retimeTicket} submit={w.save} working={w.saving} keep>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="version" value={version} />
            <p className="note">{w.newTimeHint}</p>
            <div className="two">
              <Field label={w.leavesOn} htmlFor="departsOn">
                <TextInput name="departsOn" type="date" defaultValue={day(departs)} required />
              </Field>
              <Field label={w.leavesAt} htmlFor="departs">
                <TimeField name="departs" value={clock(departs)} required />
              </Field>
            </div>
            <div className="two">
              <Field label={w.arrivesOn} htmlFor="arrivesOn">
                <TextInput name="arrivesOn" type="date" defaultValue={day(arrives)} />
              </Field>
              <Field label={w.arrivesAt} htmlFor="arrives">
                <TimeField name="arrives" value={clock(arrives)} />
              </Field>
            </div>
          </ActionForm>
        ) : null}
      </Sheet>
    </div>
  );
}

/** Deletes one that was put in by mistake. */
export function TicketRemove({ id, version, about }: { id: string; version: number; about: string }) {
  const w = useT().ticket;
  return (
    <AskForm action={removeTicket} values={{ id, version: String(version) }} ask={`${w.remove}?`} about={about} className="prog-delete press">
      <Icon name="remove" /> {w.remove}
    </AskForm>
  );
}
export function TicketFileDrop({ id, version, about }: { id: string; version: number; about: string }) {
  const w = useT().ticket;
  return (
    <AskForm action={dropTicketFile} values={{ id, version: String(version) }} ask={`${w.fileDrop}?`} about={about} className="icon-btn is-remove press" label={w.fileDrop}>
      <Icon name="remove" />
    </AskForm>
  );
}

export interface RideValues {
  by: RideBy | null;
  none: boolean;
  arranger: string;
  arrangerPhone: string;
  driverId: string;
  driver: string;
  driverPhone: string;
  vehicle: string;
  wait: string;
  /** The vehicle brings them to the place only; else it stays the whole time there. */
  only: boolean;
}

/** The vehicle at the other end: who arranges it, who drives, where it waits. */
export function RideSheet({ id, version, place, ride, people, filled }: { id: string; /** Where it arrives. */ place: string; version: number; ride: RideValues; people: { id: string; name: string; role: PersonRole }[]; filled: boolean }) {
  const t = useT();
  const w = t.ticket;
  const [open, setOpen] = useState(false);
  const [none, setNone] = useState(ride.none);
  const [listed, setListed] = useState(!!ride.driverId);
  return (
    <>
      <button type="button" className={filled ? "icon-btn press" : "btn-big btn-sec"} aria-label={filled ? w.rideEdit : undefined} title={filled ? w.rideEdit : undefined} onClick={() => setOpen(true)}>
        <Icon name={filled ? "edit" : "add"} />
        {filled ? null : w.rideAdd}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={fmt(w.rideIn, { place })}>
        <h2 className="sheet-title">{fmt(w.rideIn, { place })}</h2>
        {open ? (
          <ActionForm action={saveRide} submit={w.save} working={w.saving} keep className="ticket-form">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="version" value={version} />
            <label className="fs-check">
              <input type="checkbox" name="none" value="1" checked={none} onChange={(e) => setNone(e.target.checked)} />
              <span>{w.rideNo}</span>
            </label>
            {none ? null : (
              <>
                <fieldset className="kind-chips">
                  <legend>{w.rideBy}</legend>
                  {RIDE_BY.map((b) => (
                    <label key={b} className="kind-chip">
                      <input type="radio" name="by" value={b} defaultChecked={ride.by === b} />
                      {w.rideWho[b]}
                    </label>
                  ))}
                </fieldset>
                <fieldset className="ride-part">
                  <legend>{w.rideArranger}</legend>
                  <div className="two">
                    <Field label={w.name} htmlFor="arranger">
                      <TextInput name="arranger" maxLength={120} autoComplete="off" defaultValue={ride.arranger} />
                    </Field>
                    <Field label={w.phone} htmlFor="arrangerPhone">
                      <TextInput name="arrangerPhone" type="tel" maxLength={40} autoComplete="off" defaultValue={ride.arrangerPhone} />
                    </Field>
                  </div>
                </fieldset>
                <fieldset className="ride-part">
                  <legend>{w.rideDriver}</legend>
                  {people.length ? (
                    <div className="kind-chips">
                      <label className="kind-chip">
                        <input type="radio" name="driverKind" checked={!listed} onChange={() => setListed(false)} />
                        {w.rideTyped}
                      </label>
                      <label className="kind-chip">
                        <input type="radio" name="driverKind" checked={listed} onChange={() => setListed(true)} />
                        {w.rideFromList}
                      </label>
                    </div>
                  ) : null}
                  {listed ? (
                    <select name="driverId" className="input" aria-label={w.rideDriver} defaultValue={ride.driverId}>
                      <option value="">{w.nobody}</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {t.trip.roles[p.role]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="two">
                      <Field label={w.name} htmlFor="driver">
                        <TextInput name="driver" maxLength={120} autoComplete="off" defaultValue={ride.driver} />
                      </Field>
                      <Field label={w.phone} htmlFor="driverPhone">
                        <TextInput name="driverPhone" type="tel" maxLength={40} autoComplete="off" defaultValue={ride.driverPhone} />
                      </Field>
                    </div>
                  )}
                </fieldset>
                <Field label={w.rideVehicle} htmlFor="vehicle">
                  <TextInput name="vehicle" maxLength={80} autoComplete="off" defaultValue={ride.vehicle} />
                </Field>
                <Field label={w.rideWait} htmlFor="wait" hint={w.rideWaitHint}>
                  <TextInput name="wait" maxLength={160} autoComplete="off" defaultValue={ride.wait} hint />
                </Field>
                <label className="fs-check">
                  <input type="checkbox" name="only" value="1" defaultChecked={ride.only} />
                  <span>
                    {w.rideOnly}
                    <small>{w.rideOnlyHint}</small>
                  </span>
                </label>
              </>
            )}
          </ActionForm>
        ) : null}
      </Sheet>
    </>
  );
}
