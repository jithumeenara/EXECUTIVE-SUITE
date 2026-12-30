"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { saveStay } from "@/app/(tabs)/stay-actions";
import { ActionForm, Field, TextInput, useInvalid } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { Icon, IconTile, type IconName } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import type { BaseKind, StayKind } from "@/lib/stay-rules";

export interface StayProps {
  night: string;
  kind: StayKind;
  name: string | null;
  /** What is chosen now: the id of a home or office, or a kind. */
  value: string;
  note: string | null;
  noPosition: boolean;
  /** In a train or plane that night: where it goes ("" when not known). */
  onTheWay: string | null;
  version: string;
  /** The homes and offices; the value is a kind while none of that kind is filled in. */
  choices: { value: string; kind: BaseKind; label: string }[];
}

const ICON: Record<StayKind, IconName> = { home: "home", office: "office", away: "bed", private: "lock" };

function KindChoice({ value, choices, onChange }: { value: string; choices: StayProps["choices"]; onChange: (k: string) => void }) {
  const w = useT().stay;
  const bad = useInvalid("kind");
  return (
    <fieldset className="kind-chips" aria-invalid={bad || undefined}>
      <legend>{w.where}</legend>
      {[...choices, { value: "away", kind: "away" as const, label: "" }, { value: "private", kind: "private" as const, label: "" }].map((c) => (
        <label key={c.value} className="kind-chip">
          <input type="radio" name="kind" value={c.value} checked={value === c.value} onChange={() => onChange(c.value)} />
          {c.label || w.kinds[c.kind]}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * One line: where the member sleeps (`as="stay"`), or where the day starts, which is the night
 * before (`as="start"`). The pencil opens the same sheet for that night.
 */
export function StayRow({ stay, as, tools }: { stay: StayProps; as: "stay" | "start"; /** The car and the people of that day. */ tools?: ReactNode }) {
  const t = useT();
  const w = t.stay;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(stay.value);
  const label = stay.onTheWay !== null ? (stay.onTheWay ? fmt(t.ticket.onTheWay, { place: stay.onTheWay }) : t.ticket.onTheWayBare) : (stay.name ?? w.kinds[stay.kind]);
  const title = as === "start" ? w.startsFrom : w.tonight;
  const place = stay.kind === "away" ? (stay.name ?? "") : "";
  return (
    <>
      <div className="stay-row">
        <IconTile name={stay.onTheWay !== null ? "train" : ICON[stay.kind]} tone={stay.kind === "away" || stay.kind === "private" ? "violet" : "blue"} />
        <span>
          <small>{title}</small>
          <b>{label}</b>
          {stay.note ? <small>{stay.note}</small> : null}
          {stay.kind === "private" && as === "start" ? <small>{w.startUnknown}</small> : null}
          {stay.noPosition && stay.onTheWay === null ? stay.kind === "away" ? <small className="stay-warn">{w.noPosition}</small> : <Link href="/settings/bases">{fmt(w.fillIn, { place: label })}</Link> : null}
        </span>
        <button
          type="button"
          className="icon-btn press"
          aria-label={`${w.change}: ${title}`}
          title={w.change}
          onClick={() => {
            setKind(stay.value);
            setOpen(true);
          }}
        >
          <Icon name="edit" />
        </button>
        {tools}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.sheetTitle}>
        <h2 className="sheet-title">{w.sheetTitle}</h2>
        {open ? (
          <ActionForm action={saveStay} submit={w.save} working={w.saving} keep anyway={w.replace}>
            <input type="hidden" name="night" value={stay.night} />
            <input type="hidden" name="was" value={stay.version} />
            <input type="hidden" name="placeWas" value={place} />
            <p className="note" style={{ marginTop: 0 }}>
              {fmt(w.nightOf, { date: dmy(stay.night) })}
            </p>
            <KindChoice value={kind} choices={stay.choices} onChange={setKind} />
            {kind === "away" ? (
              <>
                <Field label={w.place} htmlFor="stay-place">
                  <HereButton field="stay-place">
                    <TextInput id="stay-place" name="place" defaultValue={place} autoComplete="off" maxLength={2000} placeholder={t.prog.placeHint} />
                  </HereButton>
                </Field>
                <Field label={w.note} htmlFor="stay-note">
                  <TextInput id="stay-note" name="note" defaultValue={stay.note ?? ""} autoComplete="off" maxLength={200} />
                </Field>
              </>
            ) : null}
            {kind === "private" ? <p className="note">{w.privateHint}</p> : null}
            <Field label={w.until} htmlFor="stay-until">
              <TextInput id="stay-until" name="until" type="date" defaultValue={stay.night} min={stay.night} required />
            </Field>
          </ActionForm>
        ) : null}
      </Sheet>
    </>
  );
}
