"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { DialogButton } from "@/components/dialog";
import { Check } from "lucide-react";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n";
import { saveDayPeople } from "./people-actions";

export interface PeopleEditorProps {
  executiveId: string;
  date: string;
  /** Under the title: whose day, and which. */
  description: string;
  /** Everybody who can be ticked, people already on the day included. */
  options: { key: string; name: string; what: string }[];
  /** Drivers of that day's trips: they go along anyway, shown ticked, changed with the trip. */
  drivers: { key: string; name: string }[];
  /** May add somebody to the staff list. */
  addsStaff: boolean;
  chosen: { key: string; from: string; until: string }[];
  /** What was stored when the page was made (peopleKey). */
  was: string;
  /** Nobody chosen yet: last time's people are ticked to start from. */
  suggested: { day: string; keys: string[] } | null;
}

/** Who goes along that day: tick the names, one button. A time only for somebody who joins or leaves halfway. */
export function PeopleEditor(props: PeopleEditorProps) {
  const t = useT().people;
  // A new form each time it is opened, from what is stored then.
  const [opened, setOpened] = useState(0);
  const none = props.chosen.length === 0;
  return (
    <DialogButton label={none ? t.add : t.change} title={t.title} description={props.description} variant="secondary" size="sm" className="shrink-0" onOpen={() => setOpened((n) => n + 1)}>
      {opened > 0 && <PeopleForm key={opened} {...props} />}
    </DialogButton>
  );
}

const TIME =
  "block h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 pointer-coarse:h-[44px]";

function PeopleForm(props: PeopleEditorProps) {
  // As it was when opened: if the day changes meanwhile, the server sees that and says so.
  const [{ executiveId, date, options, drivers, addsStaff, chosen, was, suggested }] = useState(props);
  const t = useT().people;
  const [on, setOn] = useState(() => new Set(suggested ? suggested.keys : chosen.map((c) => c.key)));
  const [timed, setTimed] = useState(() => new Set(chosen.filter((c) => c.from || c.until).map((c) => c.key)));
  const flip = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  };
  return (
    <ActionForm action={saveDayPeople} closeOnSuccess>
      <input type="hidden" name="executive" value={executiveId} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="was" value={was} />
      {suggested && <p className="rounded-xl bg-info-50 px-3 py-2.5 text-sm text-info-600">{fmt(t.suggested, { day: suggested.day })}</p>}
      {drivers.length > 0 && (
        <ul className="divide-y divide-line rounded-xl bg-canvas">
          {drivers.map((d) => (
            <li key={d.key} className="flex min-h-12 items-center gap-3 px-3 py-1.5">
              <Check className="size-5 shrink-0 text-success-600" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block break-words font-semibold leading-snug">{d.name}</span>
                <span className="block text-xs text-muted">{t.tripDriver}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {options.length === 0 ? (
        <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">{t.nobody}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {options.map((o) => {
            const ticked = on.has(o.key);
            const part = timed.has(o.key);
            const c = chosen.find((x) => x.key === o.key);
            return (
              <li key={o.key} className="px-3">
                <div className="flex items-center gap-3">
                  <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5">
                    <input type="checkbox" name="person" value={o.key} checked={ticked} onChange={() => setOn((s) => flip(s, o.key))} className="size-5 shrink-0 accent-fill" />
                    <span className="min-w-0">
                      <span className="block break-words font-semibold leading-snug">{o.name}</span>
                      {o.what && <span className="block text-xs text-muted">{o.what}</span>}
                    </span>
                  </label>
                  {ticked && (
                    <button type="button" onClick={() => setTimed((s) => flip(s, o.key))} aria-expanded={part} aria-label={`${o.name}: ${part ? t.part : t.whole}`} className="min-h-11 shrink-0 px-1 text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-[44px]">
                      {part ? t.part : t.whole}
                    </button>
                  )}
                </div>
                {ticked && part && (
                  <div className="grid grid-cols-2 gap-3 pb-3">
                    {(["from", "until"] as const).map((side) => (
                      <label key={side} className="space-y-1 text-sm font-semibold text-ink-soft">
                        {t[side]}
                        <input type="time" name={`${side} ${o.key}`} defaultValue={c?.[side] ?? ""} className={TIME} />
                      </label>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {addsStaff && (
        <Link href="/settings/staff" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-[44px]">
          {t.notListed}
        </Link>
      )}
      {options.length > 0 && <SubmitButton className="h-12 w-full text-base">{t.save}</SubmitButton>}
      {options.length > 0 && <p className="text-sm text-muted">{t.telegram}</p>}
    </ActionForm>
  );
}
