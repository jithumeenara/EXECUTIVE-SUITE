"use client";

import { useState } from "react";
import { ActionForm, Field, AskForm, QuickForm, TextInput } from "@/components/form";
import { FilePick, withFile } from "@/components/file-pick";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { LoginFields } from "../logins/forms";
import { addLoginTo, endPersonLink, removePerson, submitPerson, submitVehicle, togglePerson, toggleVehicle } from "./actions";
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
  /** "This is the member themself". */
  isMember: boolean;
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

/** One form for everybody (DECISIONS 36): what is ticked opens its own fields. `mayLogin`: the Global Admin, when adding. */
export function PersonForm({ person, leadership, mayLogin = false, executiveTaken = false, today, bases, forMember }: { person?: PersonValues; leadership?: Leadership; /** The member's name: the form adds their own login and asks nothing else. */ forMember?: string; /** The homes and offices, to choose where they work. */ bases: { id: string; name: string }[]; mayLogin?: boolean; executiveTaken?: boolean; today: string }) {
  const t = useT();
  const w = t.people;
  const photoOf = t.profile.photoLater;
  const [drives, setDrives] = useState(person?.drives ?? false);
  const [own, setOwn] = useState(person?.ownStaff ?? false);
  const [standIn, setStandIn] = useState(person?.standIn ?? false);
  const [login, setLogin] = useState(!!forMember);
  const [leader, setLeader] = useState(leadership?.on ?? false);
  const [replace, setReplace] = useState(false);
  const [member, setMember] = useState(person?.isMember ?? false);
  const reachable = !!leadership?.telegram || !!person?.login || login;
  const [base, setBase] = useState(person?.base ?? "");
  const [charge, setCharge] = useState<string[]>(person?.inCharge ?? []);
  return (
    <ActionForm action={sendPerson} submit={person ? w.save : w.addPerson} working={w.saving} className="form-card" keep>
      {person ? (
        <>
          <input type="hidden" name="id" value={person.id} />
          <input type="hidden" name="version" value={person.version} />
          <input type="hidden" name="phoneWas" value={person.phone} />
        </>
      ) : null}
      <Field label={w.name} htmlFor="name">
        <TextInput name="name" defaultValue={person?.name ?? forMember} maxLength={120} autoComplete="off" required />
      </Field>
      <Field label={w.phone} htmlFor="phone" hint={w.phoneHint}>
        <TextInput name="phone" type="tel" inputMode="tel" defaultValue={person?.phone} maxLength={20} autoComplete="off" hint />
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
      {forMember !== undefined ? <input type="hidden" name="memberAsked" value="1" /> : null}
      {forMember !== undefined ? <input type="hidden" name="isMember" value="1" /> : null}
      {forMember !== undefined ? (
        <LoginFields today={today} executiveTaken={false} member />
      ) : (
        <>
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
      {bases.length ? (
        <fieldset className="fs-group">
          <legend>{w.inCharge}</legend>
          <input type="hidden" name="inChargeAsked" value="1" />
          {person?.inCharge.map((x) => <input key={x} type="hidden" name="inChargeWas" value={x} />)}
          {bases.map((b) => (
            <label key={b.id} className="fs-check">
              <input type="checkbox" name="inCharge" value={b.id} checked={charge.includes(b.id)} onChange={(e) => setCharge((c) => (e.target.checked ? [...c, b.id] : c.filter((x) => x !== b.id)))} />
              <span>{b.name}</span>
            </label>
          ))}
          <small className="field-hint">{w.inChargeHint}</small>
        </fieldset>
      ) : null}
      <Tick name="ownStaff" label={w.ownStaff} hint={w.ownStaffHint} checked={own} onChange={setOwn} />
      {own ? (
        <Field label={w.designation} htmlFor="designation" hint={w.designationHint}>
          <TextInput name="designation" defaultValue={person?.designation} maxLength={80} autoComplete="off" hint />
        </Field>
      ) : null}
      <Tick name="standIn" label={w.standIn} hint={w.standInHint} checked={standIn} onChange={setStandIn} />
      {standIn ? (
        <Field label={w.until} htmlFor="until" hint={w.untilHint}>
          <TextInput name="until" type="date" min={today} defaultValue={person?.until} hint />
        </Field>
      ) : null}
      <input type="hidden" name="memberAsked" value="1" />
      <Tick name="isMember" label={w.isMember} hint={w.isMemberHint} checked={member} onChange={setMember} />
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
      {mayLogin && login ? <LoginFields today={today} executiveTaken={executiveTaken} /> : null}
        </>
      )}
    </ActionForm>
  );
}

/** A login for somebody already in the list (Global Admin). */
export function AddLoginTo({ id, today, executiveTaken }: { id: string; today: string; executiveTaken: boolean }) {
  const w = useT().logins;
  return (
    <ActionForm action={addLoginTo} submit={w.create} working={w.creating} className="form-card" keep>
      <input type="hidden" name="id" value={id} />
      <LoginFields today={today} executiveTaken={executiveTaken} />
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

export function VehicleForm({ vehicle, usual, drivers }: { vehicle?: { id: string; name: string; number: string; driver: string; version: number }; /** It is there by itself every day. */ usual: boolean; drivers: { id: string; name: string }[] }) {
  const t = useT();
  const w = t.people;
  return (
    <ActionForm action={submitVehicle} submit={vehicle ? w.save : w.addVehicle} working={w.saving} className="form-card" keep>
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
