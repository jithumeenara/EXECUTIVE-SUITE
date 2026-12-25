"use client";

import { useState } from "react";
import { FilePick, withFile } from "@/components/file-pick";
import { ActionForm, AskForm, Field, TextInput } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { validState } from "@/lib/people";
import { PAPER_LABEL_MAX, USUAL_PAPERS } from "@/lib/vehicle-papers";
import { dropPaper, submitPaper } from "./actions";

export interface Paper {
  id: string;
  kind: string;
  label: string;
  until: string;
  /** Has a photo or PDF (opened at /api/files/<id>). */
  file: boolean;
  version: number;
}

const send = withFile(submitPaper);

/** The four usual papers of a vehicle, added or not, then the others the office named itself. */
export function VehiclePapers({ vehicle, papers, today }: { vehicle: string; papers: Paper[]; today: string }) {
  const t = useT();
  const w = t.people;
  const [at, setAt] = useState<{ kind: string; paper: Paper | null; round: number } | null>(null);
  const [open, setOpen] = useState(false);
  const show = (kind: string, paper: Paper | null) => {
    setAt((a) => ({ kind, paper, round: (a?.round ?? 0) + 1 }));
    setOpen(true);
  };
  // Saved: the sheet closes, and the row behind it shows the new day.
  const [save] = useState(() => async (state: ActionState, form: FormData): Promise<ActionResult> => {
    const r = await send(state, form);
    if (r.ok) setOpen(false);
    return r;
  });
  const nameOf = (kind: string, p: Paper | null) => p?.label || w.paperKinds[kind as keyof typeof w.paperKinds];
  const rows = [...USUAL_PAPERS.map((kind) => ({ kind: kind as string, p: papers.find((x) => x.kind === kind) ?? null })), ...papers.filter((x) => x.kind === "other").map((p) => ({ kind: "other", p }))];
  return (
    <>
      <div className="list-box papers">
        {rows.map(({ kind, p }) => {
          const name = nameOf(kind, p);
          const state = validState(p?.until, today);
          return (
            <div key={p?.id ?? kind} className="list-row paper-row">
              <span>
                <b>{name}</b>
                <small className={p && state !== "ok" ? `paper-${state}` : undefined}>{!p ? w.paperNone : !p.until ? w.paperNoDay : fmt(state === "over" ? w.paperWasUntil : w.paperUntil, { date: dmy(p.until) })}</small>
              </span>
              {p?.file ? (
                <a href={`/api/files/${p.id}`} target="_blank" rel="noopener" className="icon-btn press" aria-label={`${w.paperOpen}: ${name}`} title={w.paperOpen}>
                  <Icon name="file" />
                </a>
              ) : null}
              <button type="button" className="icon-btn press" aria-label={`${p ? w.paperEdit : w.paperAddOne}: ${name}`} title={p ? w.paperEdit : w.paperAddOne} onClick={() => show(kind, p)}>
                <Icon name={p ? "edit" : "add"} />
              </button>
              {p ? (
                <AskForm action={dropPaper} values={{ id: p.id, version: String(p.version) }} ask={t.ask.remove} about={name} className="icon-btn is-remove press" label={`${w.paperRemove}: ${name}`}>
                  <Icon name="remove" />
                </AskForm>
              ) : null}
            </div>
          );
        })}
      </div>
      <button type="button" className="btn-big btn-sec people-add" onClick={() => show("other", null)}>
        <Icon name="add" /> {w.paperAdd}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={at ? nameOf(at.kind, at.paper) : w.papers}>
        {at ? (
          <>
            <h2 className="sheet-title">{at.kind === "other" && !at.paper ? w.paperAdd : nameOf(at.kind, at.paper)}</h2>
            <ActionForm
              key={at.round}
              action={save}
              submit={w.save}
              working={w.saving}
              keep
              secondary={
                <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
                  {t.ask.cancel}
                </button>
              }
            >
              <input type="hidden" name="vehicle" value={vehicle} />
              <input type="hidden" name="kind" value={at.kind} />
              <input type="hidden" name="version" value={at.paper?.version ?? ""} />
              {at.kind !== "other" ? null : at.paper ? (
                <input type="hidden" name="label" value={at.paper.label} />
              ) : (
                <Field label={w.paperName} htmlFor="label" hint={w.paperNameHint}>
                  <TextInput name="label" maxLength={PAPER_LABEL_MAX} autoComplete="off" required hint />
                </Field>
              )}
              <Field label={w.validUntil} htmlFor="until" hint={w.validUntilHint}>
                <TextInput name="until" type="date" defaultValue={at.paper?.until} hint />
              </Field>
              <Field label={w.paperFile} htmlFor="file" hint={w.paperFileHint}>
                <FilePick prompt={at.paper?.file ? w.paperFileNew : t.filePick.choose} accept="application/pdf,image/jpeg,image/png,image/webp" describedBy="file-hint" />
              </Field>
            </ActionForm>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
