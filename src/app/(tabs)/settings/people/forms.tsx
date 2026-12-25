"use client";

import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { PERSON_ROLES } from "@/lib/people";
import { endPersonLink, submitPerson, submitVehicle, togglePerson, toggleVehicle } from "./actions";

export function PersonForm({ person }: { person?: { id: string; name: string; role: string; phone: string; version: number } }) {
  const t = useT();
  const w = t.people;
  return (
    <ActionForm action={submitPerson} submit={person ? w.save : w.addPerson} working={w.saving} className="form-card" keep>
      {person ? (
        <>
          <input type="hidden" name="id" value={person.id} />
          <input type="hidden" name="version" value={person.version} />
          <input type="hidden" name="phoneWas" value={person.phone} />
        </>
      ) : null}
      <Field label={w.name} htmlFor="name">
        <TextInput name="name" defaultValue={person?.name} maxLength={120} autoComplete="off" required />
      </Field>
      <Field label={w.role} htmlFor="role">
        <select id="role" name="role" defaultValue={person?.role ?? "driver"}>
          {PERSON_ROLES.map((r) => (
            <option key={r} value={r}>
              {w.roles[r]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={w.phone} htmlFor="phone" hint={w.phoneHint}>
        <TextInput name="phone" type="tel" inputMode="tel" defaultValue={person?.phone} maxLength={20} autoComplete="off" hint />
      </Field>
    </ActionForm>
  );
}

export function VehicleForm({ vehicle, drivers }: { vehicle?: { id: string; name: string; number: string; driver: string; version: number }; drivers: { id: string; name: string }[] }) {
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
  const w = useT().people;
  return (
    <QuickForm action={endPersonLink} values={{ id }} className="prog-delete press">
      {w.telegramEnd}
    </QuickForm>
  );
}
