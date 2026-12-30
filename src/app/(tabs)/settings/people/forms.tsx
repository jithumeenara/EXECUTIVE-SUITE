"use client";

import { CheckedInput } from "@/components/checked-input";
import { useState } from "react";
import { ActionForm, Field, AskForm, QuickForm, TextInput } from "@/components/form";
import { FilePick, withFile } from "@/components/file-pick";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { LoginFields } from "../logins/forms";
import { addLoginTo, endPersonLink, removePerson, removeVehiclePhoto, submitPerson, submitVehicle, togglePerson, toggleVehicle } from "./actions";
import { DeleteAsk } from "./delete-ask";

export interface PersonValues {
  id: string;
  name: string;
  phone: string;
  /** Where the photo is served, or null. */
  photo: string | null;
  /** The photo of somebody with a login is changed by the Global Admin (or by themself). */
  mayPhoto: boolean;
  drives: boolean;
  ownStaff: boolean;
  designation: string;
  standIn: boolean;
  until: string;
  licence: string;
  licenceUntil: string;
  base: string;
  /** The homes and offices they are in charge of. */
  inCharge: string[];
  version: number;
  login: boolean;
  /** This row is the member themself. */
  isMember: boolean;
  /** Somebody said they are not the member: the Global Admin can say otherwise again. */
  notMember?: boolean;
}

/** The office leader's tick: given to the Global Admin's form only. */
export interface Leadership {
  /** This person is the leader now. */
  on: boolean;
  /** Another one who is, to be replaced. */
  other: { id: string; name: string } | null;
  /** They have a Telegram link; a login counts too. */
  telegram: boolean;
}

// A big phone photo is made smaller in the browser first.
const sendPerson = withFile(submitPerson);

function Tick({ name, label, hint, checked, onChange }: { name: string; label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="fs-check">
      <input type="checkbox" name={name} value="1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  );
}

/** A home or an office to choose from; `chief`: who is in charge there, for the Global Admin's form only. */
export interface OfficeChoice {
  id: string;
  name: string;
  chief?: { id: string; name: string } | null;
}

/**
 * One form for everybody (DECISIONS 36, 116). Each thing is asked once, and what is ticked opens its own
 * fields. `mayLogin`: whoever may add logins, when adding. `ga`: the Global Admin's own choices as well.
 */
export function PersonForm({ person, leadership, ga = false, mayLogin = false, today, bases }: { person?: PersonValues; leadership?: Leadership; ga?: boolean; mayLogin?: boolean; bases: OfficeChoice[]; today: string }) {
  const t = useT();
  const w = t.people;
  const photoOf = t.profile.photoLater;
  const [drives, setDrives] = useState(person?.drives ?? false);
  const [standIn, setStandIn] = useState(person?.standIn ?? false);
  const [login, setLogin] = useState(false);
  const [leader, setLeader] = useState(leadership?.on ?? false);
  const [replace, setReplace] = useState(false);
  // The member's own row: nothing of the office is asked, only whether it is still them.
  const [member, setMember] = useState(person?.isMember ?? false);
  const reachable = !!leadership?.telegram || !!person?.login || login;
  const [base, setBase] = useState(person?.base ?? "");
  const [charge, setCharge] = useState<string[]>(person?.inCharge ?? []);
  const office = bases.find((b) => b.id === base);
  const elsewhere = bases.filter((b) => b.id !== base && charge.includes(b.id));
  const chief = office?.chief && office.chief.id !== person?.id ? office.chief : null;
  return (
    <ActionForm action={sendPerson} submit={person ? w.save : w.addPerson} working={w.saving} className="form-card" keep>
      {person ? (
        <>
          <input type="hidden" name="id" value={person.id} />
          <input type="hidden" name="version" value={person.version} />
          <input type="hidden" name="phoneWas" value={person.phone} />
        </>
      ) : null}
      {member && person ? (
        <input type="hidden" name="name" value={person.name} />
      ) : (
        <Field label={w.name} htmlFor="name">
          <TextInput name="name" defaultValue={person?.name} maxLength={120} autoComplete="off" required />
        </Field>
      )}
      <Field label={w.phone} htmlFor="phone" hint={w.phoneHint}>
        <CheckedInput check="phone" was={person?.phone} name="phone" type="tel" inputMode="tel" defaultValue={person?.phone} maxLength={20} autoComplete="off" hint />
      </Field>
      {person?.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
        <img src={person.photo} alt={fmt(photoOf, { name: person.name })} className="person-face" width={96} height={96} />
      ) : null}
      {!person || person.mayPhoto ? (
        <Field label={w.photo} htmlFor="file" hint={w.photoHint}>
          <FilePick prompt={person?.photo ? w.changePhoto : w.addPhoto} accept="image/jpeg,image/png,image/webp" describedBy="file-hint" />
        </Field>
      ) : null}
      {person?.isMember || person?.notMember ? (
        <>
          <input type="hidden" name="memberAsked" value="1" />
          <Tick name="isMember" label={w.isMember} hint={w.isMemberHint} checked={member} onChange={setMember} />
        </>
      ) : null}
      {member && person ? (
        // What was filled in before stays as it is.
        <>
          {person.drives ? <input type="hidden" name="drives" value="1" /> : null}
          {person.ownStaff ? <input type="hidden" name="ownStaff" value="1" /> : null}
          {person.standIn ? <input type="hidden" name="standIn" value="1" /> : null}
          <input type="hidden" name="licence" value={person.licence} />
          <input type="hidden" name="licenceUntil" value={person.licenceUntil} />
          <input type="hidden" name="base" value={person.base} />
          <input type="hidden" name="designation" value={person.designation} />
          <input type="hidden" name="until" value={person.until} />
        </>
      ) : (
        <>
          <Field label={w.designation} htmlFor="designation" hint={w.designationHint}>
            <TextInput name="designation" defaultValue={person?.designation} maxLength={80} autoComplete="off" hint />
          </Field>
          <Field label={w.whose} htmlFor="ownStaff">
            <select id="ownStaff" name="ownStaff" defaultValue={person?.ownStaff ? "1" : ""}>
              <option value="">{w.paStaff}</option>
              <option value="1">{w.ownStaff}</option>
            </select>
          </Field>
          <Tick name="drives" label={w.drives} hint={w.drivesHint} checked={drives} onChange={setDrives} />
          {drives ? (
            <>
              <Field label={w.licence} htmlFor="licence" hint={w.licenceHint}>
                <TextInput name="licence" defaultValue={person?.licence} maxLength={25} autoComplete="off" autoCapitalize="characters" spellCheck={false} hint />
              </Field>
              <Field label={w.licenceUntil} htmlFor="licenceUntil">
                <TextInput name="licenceUntil" type="date" defaultValue={person?.licenceUntil} />
              </Field>
            </>
          ) : null}
          {bases.length ? (
            <Field label={w.base} htmlFor="base" hint={w.baseHint}>
              <select id="base" name="base" value={base} onChange={(e) => setBase(e.target.value)} aria-describedby="base-hint">
                <option value="">{w.baseNone}</option>
                {bases.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {ga && bases.length ? (
            <>
              <input type="hidden" name="inChargeAsked" value="1" />
              {person?.inCharge.map((x) => <input key={x} type="hidden" name="inChargeWas" value={x} />)}
              {elsewhere.map((b) => <input key={b.id} type="hidden" name="inCharge" value={b.id} />)}
              {office ? (
                <label className="fs-check">
                  <input type="checkbox" name="inCharge" value={office.id} checked={charge.includes(office.id)} onChange={(e) => setCharge((c) => (e.target.checked ? [...c, office.id] : c.filter((x) => x !== office.id)))} />
                  <span>
                    {w.inChargeHere}
                    <small>{chief ? fmt(w.inChargeNow, { name: chief.name }) : w.inChargeHereHint}</small>
                  </span>
                </label>
              ) : null}
            </>
          ) : null}
          {elsewhere.length ? <p className="field-hint">{fmt(w.inChargeOf, { office: elsewhere.map((b) => b.name).join(", ") })}</p> : null}
          <Tick name="standIn" label={w.standIn} hint={w.standInHint} checked={standIn} onChange={setStandIn} />
          {standIn ? (
            <Field label={w.until} htmlFor="until" hint={w.untilHint}>
              <TextInput name="until" type="date" min={today} defaultValue={person?.until} hint />
            </Field>
          ) : null}
          {leadership ? (
            <>
              <input type="hidden" name="leaderAsked" value="1" />
              <Tick name="leader" label={w.officeLeader} hint={w.officeLeaderHint} checked={leader} onChange={setLeader} />
              {leader && leadership.other ? (
                <label className="fs-check">
                  <input type="checkbox" name="leaderReplace" value={leadership.other.id} checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                  <span>{fmt(w.leaderReplace, { name: leadership.other.name })}</span>
                </label>
              ) : null}
              {leader && !reachable ? <p className="note">{w.leaderUnreached}</p> : null}
            </>
          ) : null}
          {mayLogin ? <Tick name="login" label={w.needsLogin} hint={w.needsLoginHint} checked={login} onChange={setLogin} /> : null}
          {mayLogin && login ? <LoginFields drives={drives} ga={ga} /> : null}
        </>
      )}
    </ActionForm>
  );
}

/** A login for somebody already in the list. */
export function AddLoginTo({ id, drives, ga }: { id: string; drives: boolean; ga: boolean }) {
  const w = useT().logins;
  return (
    <ActionForm action={addLoginTo} submit={w.create} working={w.creating} className="form-card" keep>
      <input type="hidden" name="id" value={id} />
      <LoginFields drives={drives} ga={ga} />
    </ActionForm>
  );
}

export function DeletePerson({ id, name, version, login }: { id: string; name: string; version: number; login: boolean }) {
  const w = useT().people;
  return (
    <DeleteAsk open={w.delete} title={fmt(w.deleteAsk, { name })} hint={login ? w.deleteHintLogin : w.deleteHint}>
      {(close) => (
        <ActionForm action={removePerson} submit={w.deleteYes} working={w.deleting} className="delete-form" secondary={close}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
        </ActionForm>
      )}
    </DeleteAsk>
  );
}

const sendVehicle = withFile(submitVehicle);

export function VehicleForm({ vehicle, usual, drivers, offices }: { vehicle?: { id: string; name: string; number: string; driver: string; version: number; photo: string | null; offices: string[] }; offices: OfficeChoice[]; /** It is there by itself every day. */ usual: boolean; drivers: { id: string; name: string }[] }) {
  const t = useT();
  const w = t.people;
  return (
    <ActionForm action={sendVehicle} submit={vehicle ? w.save : w.addVehicle} working={w.saving} className="form-card" keep>
      {vehicle ? (
        <>
          <input type="hidden" name="id" value={vehicle.id} />
          <input type="hidden" name="version" value={vehicle.version} />
        </>
      ) : null}
      <Field label={w.vehicleName} htmlFor="name" hint={w.vehicleNameHint}>
        <TextInput name="name" defaultValue={vehicle?.name} maxLength={120} autoComplete="off" required hint />
      </Field>
      <Field label={w.number} htmlFor="number" hint={w.numberHint}>
        <TextInput name="number" defaultValue={vehicle?.number} maxLength={30} autoComplete="off" autoCapitalize="characters" hint />
      </Field>
      {vehicle?.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
        <img src={vehicle.photo} alt={fmt(t.profile.photoLater, { name: vehicle.name })} className="car-photo" />
      ) : null}
      <Field label={w.vehiclePhoto} htmlFor="file" hint={w.vehiclePhotoHint}>
        <FilePick key={vehicle?.version} prompt={vehicle?.photo ? w.changePhoto : w.addPhoto} accept="image/jpeg,image/png,image/webp" describedBy="file-hint" />
      </Field>
      {offices.length === 1 ? <p className="note">{fmt(w.vehicleOffice, { name: offices[0].name })}</p> : null}
      {offices.length > 1 ? (
        <fieldset className="car-offices">
          <legend>{w.vehicleOffices}</legend>
          <small className="field-hint">{w.vehicleOfficesHint}</small>
          {offices.map((o) => (
            <label key={o.id} className="fs-check">
              <input type="checkbox" name="office" value={o.id} defaultChecked={vehicle?.offices.includes(o.id)} />
              <span>{o.name}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <Field label={w.usualDriver} htmlFor="driver">
        <select id="driver" name="driver" defaultValue={vehicle?.driver ?? ""}>
          <option value="">{w.noDriver}</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </Field>
      <label className="fs-check">
        <input type="checkbox" name="usual" value="1" defaultChecked={usual} />
        <span>
          {t.car.usualOne}
          <small>{t.car.usualHint}</small>
        </span>
      </label>
      {vehicle ? null : <p className="note">{w.papersNext}</p>}
    </ActionForm>
  );
}

export function DropVehiclePhoto({ id, name, version }: { id: string; name: string; version: number }) {
  const w = useT().people;
  return (
    <AskForm action={removeVehiclePhoto} ask={w.vehiclePhotoDrop} about={name} values={{ id, version: String(version) }} className="prog-delete press">
      {w.vehiclePhotoDrop}
    </AskForm>
  );
}

export function SwitchButton({ kind, id, active }: { kind: "person" | "vehicle"; id: string; active: boolean }) {
  const t = useT();
  return (
    <div className="switch-login">
      <QuickForm action={kind === "person" ? togglePerson : toggleVehicle} values={{ id, on: active ? "0" : "1" }} className={`btn-big ${active ? "btn-sec" : "btn-pri"}`}>
        {active ? t.people.switchOff : t.people.switchOn}
      </QuickForm>
    </div>
  );
}

export function EndLinkButton({ id }: { id: string }) {
  const t = useT();
  const w = t.people;
  return (
    <AskForm action={endPersonLink} ask={t.ask.end} about={w.telegramEnd} values={{ id }} className="prog-delete press">
      {w.telegramEnd}
    </AskForm>
  );
}
