"use client";

import Link from "next/link";
import type { Route } from "next";
import { useActionState } from "react";
import { ActionForm, Answer, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import { PHONE_MONTHS, type PersonalRow } from "@/lib/privacy";
import { findPerson, saveContact, saveMonths } from "./actions";

export function ContactForm({ value }: { value: string }) {
  const w = useT().privacy;
  return (
    <ActionForm action={saveContact} submit={w.save} working={w.working} className="form-card" keep>
      <input type="hidden" name="was" value={value} />
      <Field label={w.contact} hint={w.contactHint} htmlFor="contact">
        <TextInput name="contact" maxLength={300} defaultValue={value} hint />
      </Field>
    </ActionForm>
  );
}

export function MonthsForm({ value }: { value: string }) {
  const w = useT().privacy;
  return (
    <ActionForm action={saveMonths} submit={w.save} working={w.working} className="form-card" keep anyway={w.monthsYes}>
      <input type="hidden" name="was" value={value} />
      <Field label={w.months} hint={w.monthsHint} htmlFor="months">
        <select id="months" name="months" defaultValue={value} aria-describedby="months-hint">
          {PHONE_MONTHS.map((m) => (
            <option key={m} value={m}>
              {m ? fmt(w.monthsAfter, { n: m }) : w.monthsNever}
            </option>
          ))}
        </select>
      </Field>
    </ActionForm>
  );
}

/** Looks one person up; the result can be saved as a file to hand over. */
export function FindForm() {
  const t = useT();
  const w = t.privacy;
  const [state, run, pending] = useActionState(findPerson, null);
  const line = (r: PersonalRow) => [w.where[r.where], r.name, r.phone, r.about, r.day ? dmy(r.day) : null].filter(Boolean).join(" · ");
  const download = (rows: PersonalRow[]) => {
    // The mark at the start lets Windows programs read Malayalam.
    const url = URL.createObjectURL(new Blob(["﻿", rows.map(line).join("\r\n"), "\r\n"], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "personal-data.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const rows = state?.rows;
  return (
    <>
      <form action={run} className="form form-card" aria-busy={pending || undefined} noValidate>
        <Field label={w.who} hint={w.whoHint} htmlFor="who">
          <TextInput name="who" maxLength={120} autoComplete="off" hint />
        </Field>
        <Answer state={state?.result.ok ? null : (state?.result ?? null)} />
        <button type="submit" className="btn-big btn-pri" disabled={pending}>
          {pending ? w.working : w.find}
        </button>
      </form>
      {rows ? (
        <div role="status" className="mt-[14px]">
          <p className="note">{rows.length ? fmt(state?.more ? w.foundMore : w.found, { n: rows.length }) : w.foundNone}</p>
          {rows.length ? (
            <>
              <ul className="list-box history-list">
                {rows.map((r, i) => (
                  <li key={i}>
                    <Link href={r.href as Route} className="history-row block press">
                      <b>{r.name || "–"}</b>
                      {r.phone ? <p>{r.phone}</p> : null}
                      <small>{[w.where[r.where], r.about, r.day ? dmy(r.day) : null].filter(Boolean).join(" · ")}</small>
                    </Link>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn-big btn-sec mt-[14px]" onClick={() => download(rows)}>
                {w.download}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
