"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { OfficersField } from "@/components/officers-field";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { NEW_STAGE } from "@/lib/stage-list";
import { deleteWork, submitDays, submitMove, submitStagePlan } from "./actions";

type Option = { id: string; name: string };

/** ഫയൽ നീങ്ങി: one fixed button that opens the sheet (stage, officer, date, spent so far, note). */
export function FileMovedSheet({
  workId,
  was,
  stages,
  officers,
  stageId,
  officerIds,
  planned,
  today,
  minDay,
  spent,
}: {
  workId: string;
  was: string;
  stages: Option[];
  officers: Option[];
  stageId: string;
  /** With whom it is now. */
  officerIds: string[];
  /** The officers chosen for a stage beforehand. */
  planned: Record<string, string[]>;
  today: string;
  minDay: string;
  spent: string;
}) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState(stageId);
  const show = () => {
    setStage(stageId);
    setOpen(true);
  };
  return (
    <>
      <div className="work-foot">
        <button type="button" className="btn-big btn-pri" onClick={show}>
          {w.fileMoved}
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.fileMoved}>
        <h2 className="sheet-title">{w.fileMoved}</h2>
        <ActionForm
          action={submitMove}
          submit={w.save}
          working={w.saving}
          keep
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          }
        >
          <input type="hidden" name="workId" value={workId} />
          <input type="hidden" name="was" value={was} />
          <Field label={w.stage} htmlFor="stageId">
            <select id="stageId" name="stageId" value={stage} onChange={(e) => setStage(e.target.value)} required>
              {stageId ? null : <option value="">{w.chooseStage}</option>}
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <OfficersField key={stage} label={w.nowWith} officers={officers} chosen={planned[stage] ?? officerIds} />
          <Field label={w.day} htmlFor="day">
            <TextInput name="day" type="date" defaultValue={today} max={today} min={minDay || undefined} required />
          </Field>
          <Field label={w.spentSoFar} htmlFor="spent" hint={fmt(w.spentHint, { amount: spent })}>
            <TextInput name="spent" inputMode="numeric" autoComplete="off" maxLength={20} hint />
          </Field>
          <Field label={w.note} htmlFor="note">
            <TextInput name="note" autoComplete="off" maxLength={500} />
          </Field>
        </ActionForm>
      </Sheet>
    </>
  );
}

const QUICK = [3, 5, 7, 10, 15, 30];

/** ദിവസം കൂട്ടുക: lengthens only the hold the page shows. */
export function AddDaysSheet({ workId, moveId, shown }: { workId: string; moveId: string; shown: number }) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState("7");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        {w.addDays}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.addDays}>
        <h2 className="sheet-title">{w.howManyDays}</h2>
        <ActionForm
          action={submitDays}
          submit={w.add}
          working={w.saving}
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          }
        >
          <input type="hidden" name="workId" value={workId} />
          <input type="hidden" name="moveId" value={moveId} />
          <input type="hidden" name="shown" value={shown} />
          <div className="day-chips" role="group" aria-label={w.howManyDays}>
            {QUICK.map((n) => (
              <button key={n} type="button" aria-pressed={days === String(n)} onClick={() => setDays(String(n))}>
                {n}
              </button>
            ))}
          </div>
          <Field label={w.otherDays} htmlFor="days">
            <TextInput name="days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} maxLength={3} autoComplete="off" />
          </Field>
        </ActionForm>
      </Sheet>
    </>
  );
}

/** The bin in the header: asks once more before taking the work off. */
export function RemoveWorkSheet({ id, version, name }: { id: string; version: number; name: string }) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-btn is-remove press" aria-label={w.remove} title={w.remove} onClick={() => setOpen(true)}>
        <Icon name="remove" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.remove}>
        <h2 className="sheet-title">{w.remove}</h2>
        <p className="note">{fmt(w.removeAsk, { name })}</p>
        <ActionForm
          action={deleteWork}
          submit={w.removeYes}
          working={w.saving}
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          }
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
        </ActionForm>
      </Sheet>
    </>
  );
}

export interface PlanStage {
  id: string;
  name: string;
  /** Expected day as typed in a date field, and shown (already in the person's language). */
  expectedOn: string;
  expectedText: string;
  /** The amount for the field, and shown with the rupee sign. */
  amount: string;
  amountText: string;
  /** The officers chosen for it, and their names. */
  officerIds: string[];
  officerText: string;
  past: boolean;
  canSkip: boolean;
}

/**
 * The coming stages of the timeline (each a button), "Add a stage", the skipped stages and the
 * planned total. One sheet serves all of them, so its fields exist once on the page. Amounts and
 * days here change no sum. Every form posts the version the page showed.
 */
export function StagePlanner({
  workId,
  version,
  past,
  ahead,
  done,
  addable,
  slots,
  skipped,
  officers,
  plannedText,
  overText,
}: {
  workId: string;
  version: number;
  past: ReactNode;
  ahead: PlanStage[];
  /** Stages the file has been at that have a date or an amount. */
  done: PlanStage[];
  addable: Option[];
  /** The coming stages a new one can be put before. */
  slots: Option[];
  skipped: Option[];
  officers: Option[];
  plannedText: string;
  overText: string;
}) {
  const t = useT();
  const w = t.work;
  const [pick, setPick] = useState<{ kind: "plan"; id: string } | { kind: "add" } | null>(null);
  // A new form each time the sheet opens, so an old answer is not shown again.
  const [round, setRound] = useState(0);
  const [addId, setAddId] = useState("");
  const open = (p: NonNullable<typeof pick>) => {
    setRound((n) => n + 1);
    if (p.kind === "add") setAddId(addable[0]?.id ?? NEW_STAGE);
    setPick(p);
  };
  const planned = pick?.kind === "plan" ? ([...ahead, ...done].find((s) => s.id === pick.id) ?? null) : null;
  // The sheet closes by itself when its stage is gone (skipped, or added to the list).
  const shown = pick?.kind === "add" || !!planned;
  // The one that was chosen may have been added meanwhile.
  const adding = addId === NEW_STAGE || addable.some((s) => s.id === addId) ? addId : (addable[0]?.id ?? NEW_STAGE);
  const close = () => setPick(null);
  const title = pick?.kind === "add" ? w.addStage : (planned?.name ?? w.planStage);
  return (
    <>
      <div className="work-tl">
        {past}
        {ahead.map((s) => (
          <div key={s.id} className="work-e fut">
            <time />
            <i className="nd" aria-hidden="true" />
            <button type="button" className="cd work-plan press" onClick={() => open({ kind: "plan", id: s.id })}>
              <b>{s.name}</b>
              {s.expectedText || s.amountText ? (
                <small className={s.past ? "work-late" : undefined}>{[s.expectedText, s.amountText].filter(Boolean).join(" · ")}</small>
              ) : null}
              {s.officerText ? <small>{s.officerText}</small> : null}
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="work-quiet press" onClick={() => open({ kind: "add" })}>
        {w.addStage}
      </button>
      {skipped.length ? (
        <div className="work-skipped">
          <small>{w.skipped}</small>
          {skipped.map((s) => (
            <div key={s.id} className="work-skip-row">
              <span>{s.name}</span>
              <QuickForm action={submitStagePlan} values={{ workId, version: String(version), stageId: s.id, use: "1", expectedOn: "", amount: "" }} className="work-quiet press">
                {w.bringBack}
              </QuickForm>
            </div>
          ))}
        </div>
      ) : null}
      {done.map((s) => (
        <button key={s.id} type="button" className="work-quiet work-done-plan press" onClick={() => open({ kind: "plan", id: s.id })}>
          {[s.name, s.expectedText, s.amountText].filter(Boolean).join(" · ")}
        </button>
      ))}
      {plannedText ? <p className="note">{plannedText}</p> : null}
      {overText ? <p className="note work-over">{overText}</p> : null}
      <Sheet open={shown} onClose={close} label={title}>
        {shown ? (
          <>
            <h2 className="sheet-title">{title}</h2>
            <ActionForm
              key={`${round}-${pick?.kind === "plan" ? pick.id : "add"}`}
              action={submitStagePlan}
              submit={w.save}
              working={w.saving}
              keep
              secondary={
                <button type="button" className="btn-big btn-sec" onClick={close}>
                  {w.cancel}
                </button>
              }
            >
              <input type="hidden" name="workId" value={workId} />
              <input type="hidden" name="version" value={version} />
              <input type="hidden" name="use" value="1" />
              {pick?.kind === "add" ? (
                <>
                  <Field label={w.stage} htmlFor="plan-stage" hint={adding === NEW_STAGE ? undefined : w.addStageHint}>
                    <select id="plan-stage" name="stageId" value={adding} onChange={(e) => setAddId(e.target.value)} required>
                      {addable.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                      <option value={NEW_STAGE}>{w.newStage}</option>
                    </select>
                  </Field>
                  {adding === NEW_STAGE ? (
                    <>
                      <Field label={w.newStageName} htmlFor="newStage">
                        <TextInput name="newStage" maxLength={120} autoComplete="off" required />
                      </Field>
                      <Field label={w.goes} htmlFor="before">
                        <select id="before" name="before" defaultValue={slots[0]?.id ?? ""}>
                          {slots.map((s) => (
                            <option key={s.id} value={s.id}>
                              {fmt(w.goesBefore, { name: s.name })}
                            </option>
                          ))}
                          <option value="">{w.goesLast}</option>
                        </select>
                      </Field>
                      <fieldset className="kind-chips">
                        <legend>{w.scope}</legend>
                        <label className="kind-chip">
                          <input type="radio" name="scope" value="one" defaultChecked />
                          {w.scopeOne}
                        </label>
                        <label className="kind-chip">
                          <input type="radio" name="scope" value="all" />
                          {w.scopeAll}
                        </label>
                      </fieldset>
                      <Field label={t.fundSet.alertDays} htmlFor="alertDays">
                        <TextInput name="alertDays" inputMode="numeric" autoComplete="off" maxLength={3} defaultValue="6" required />
                      </Field>
                    </>
                  ) : null}
                </>
              ) : (
                <input type="hidden" name="stageId" value={planned?.id ?? ""} />
              )}
              <OfficersField label={w.stageOfficers} officers={officers} chosen={planned?.officerIds} />
              <Field label={w.expectedOn} htmlFor="expectedOn">
                <TextInput name="expectedOn" type="date" defaultValue={planned?.expectedOn ?? ""} />
              </Field>
              <Field label={w.instalment} htmlFor="amount" hint={w.instalmentHint}>
                <TextInput name="amount" inputMode="numeric" autoComplete="off" maxLength={20} defaultValue={planned?.amount ?? ""} hint />
              </Field>
            </ActionForm>
            {planned?.canSkip ? (
              <QuickForm action={submitStagePlan} values={{ workId, version: String(version), stageId: planned.id, use: "0", expectedOn: "", amount: "" }} className="btn-big btn-sec">
                {w.skipStage}
              </QuickForm>
            ) : null}
          </>
        ) : null}
      </Sheet>
    </>
  );
}
