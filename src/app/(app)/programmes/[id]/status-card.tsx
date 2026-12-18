import { Clock, Ellipsis } from "lucide-react";
import { DialogButton } from "@/components/dialog";
import { ActionForm, LockForm, QuickActionForm, SubmitButton, TextField } from "@/components/form";
import { Badge, buttonClass, Card, CardBody, CardHeader, cn } from "@/components/ui";
import { fmt } from "@/i18n";
import { longDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";
import { PROGRAMME_STATUS, statusSteps, type ProgrammeStatusValue } from "@/lib/labels";
import { durationText } from "@/lib/issue-text";
import { formatTime, minutesBetween } from "@/lib/time";
import { changeProgrammeStatus, clearExtension, extendProgramme } from "../actions";
import { ActivateProgrammeForm, CancelProgrammeForm, PostponeProgrammeForm } from "./change-request-forms";
import { addMinutesImpact, type ExtensionImpact } from "@/lib/extension-impact";

const ADD = [15, 30, 45, 60];

/**
 * The status of a programme: what it is now (badge), then one line with the next step in red, at most
 * one more step beside it, and "More" for everything else. Cancelling is never a red button beside the
 * main one: it sits last in the popup and asks for a reason.
 */
export async function StatusCard({
  programme: p,
  allowed,
  clashes,
  canPostpone,
  cancel,
  canExtend,
  canReset,
  notYet,
  impact = { kind: "none" },
}: {
  programme: { id: string; status: ProgrammeStatusValue; officialStart: Date; officialEnd: Date; expectedEnd: Date | null };
  allowed: ProgrammeStatusValue[];
  /** Clashes when it goes back on the schedule: that step asks for "Save anyway" and a reason. */
  clashes: string[];
  canPostpone: boolean;
  /** "ask": the cancellation goes to the Primary PA or Lead PA first. */
  cancel: "no" | "yes" | "ask";
  canExtend: boolean;
  canReset: boolean;
  /** Its day has not come: nothing that happened can be recorded. */
  notYet: boolean;
  /** What adding minutes does to the next programme, shown before anybody taps (PRG-05). */
  impact?: ExtensionImpact;
}) {
  const locale = await getLocale();
  const dictionary = dictionaryFor(locale);
  const t = dictionary.programmeStatus;
  const { main, steps, more } = statusSteps(p.status, allowed);
  const extended = p.expectedEnd !== null && p.expectedEnd > p.officialEnd ? p.expectedEnd : null;
  const shownEnd = (extended ?? p.officialEnd).toISOString();
  const others = more.length > 0 || canPostpone || cancel !== "no";
  const ti = dictionary.programme.impact;
  const impactLine =
    impact.kind === "none"
      ? ti.none
      : impact.kind === "unknown"
        ? fmt(ti.unknown, { title: impact.next.title, time: formatTime(impact.next.start) })
        : impact.spare > 0
          ? fmt(ti.spare, { title: impact.next.title, time: formatTime(impact.next.start), spare: durationText(impact.spare, locale) })
          : fmt(ti.noSpare, { title: impact.next.title, time: formatTime(impact.next.start) });
  // Said in words as well as colour: a button that makes the next programme late says by how much.
  const effect = (m: number) => {
    const e = addMinutesImpact(impact, m);
    if (impact.kind !== "known" || e.tone === "ok" || e.tone === "unknown") return { tone: e.tone, text: "" };
    return { tone: e.tone, text: e.tone === "late" ? fmt(ti.late, { title: impact.next.title, late: durationText(e.lateBy, locale) }) : fmt(ti.tight, { title: impact.next.title }) };
  };
  const clashing = (to: ProgrammeStatusValue) => clashes.length > 0 && (to === "PLANNED" || to === "CONFIRMED");

  const step = (to: ProgrammeStatusValue, variant: "primary" | "secondary", className: string) =>
    clashing(to) ? (
      <ActivateProgrammeForm key={to} programmeId={p.id} to={to as "PLANNED" | "CONFIRMED"} label={t.mark[to]} clashes={clashes} />
    ) : (
      <QuickActionForm key={to} action={changeProgrammeStatus} className={className}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="to" value={to} />
        <input type="hidden" name="note" value="" />
        <button type="submit" className={buttonClass(variant, "md", "w-full px-2 sm:px-4")}>
          {t.mark[to]}
        </button>
      </QuickActionForm>
    );

  return (
    <Card>
      <CardHeader title={t.title} icon={<Clock />} action={<Badge tone={PROGRAMME_STATUS[p.status].tone}>{dictionary.status[p.status]}</Badge>} />
      <CardBody className="space-y-4">
        {notYet && ["PLANNED", "CONFIRMED"].includes(p.status) && <p className="text-sm text-muted">{fmt(t.notYet, { day: longDay(p.officialStart, locale) })}</p>}
        {(steps.length > 0 || others) && (
          <div className={cn("flex gap-2", clashes.length > 0 && "flex-wrap")}>
            {steps.map((to) => step(to, to === main ? "primary" : "secondary", "min-w-0 flex-1 sm:flex-none"))}
            {others && (
              // A new status is a new popup: it closes when the change is saved.
              <DialogButton
                key={p.status}
                label={steps.length > 0 ? <span className="hidden sm:inline">{t.more}</span> : t.change}
                ariaLabel={steps.length > 0 ? `${t.more}: ${t.change}` : undefined}
                title={t.change}
                icon={steps.length > 0 ? <Ellipsis className="size-5 shrink-0" aria-hidden="true" /> : undefined}
                variant="secondary"
                className={steps.length > 0 ? "w-11 shrink-0 gap-0 px-0 pointer-coarse:w-[44px] sm:w-auto sm:gap-2 sm:px-4 sm:pointer-coarse:w-auto" : undefined}
              >
                <div className="space-y-2">
                  {more.map((to) => step(to, "secondary", "block"))}
                  {canPostpone && <PostponeProgrammeForm programmeId={p.id} />}
                  {cancel !== "no" && <CancelProgrammeForm programmeId={p.id} needsApproval={cancel === "ask"} />}
                </div>
              </DialogButton>
            )}
          </div>
        )}
        {canExtend && (
          <div className="border-t border-line pt-3">
            <p className="text-sm text-muted">{fmt(t.over, { time: formatTime(p.officialEnd) })}</p>
            <p className="mb-2 text-sm text-muted">{impactLine}</p>
            <div className="flex gap-2">
              {ADD.map((m) => {
                const e = effect(m);
                return (
                  <QuickActionForm key={m} action={extendProgramme} className="min-w-0 flex-1 sm:flex-none">
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="minutes" value={m} />
                    <input type="hidden" name="end" value={shownEnd} />
                    {e.text && (
                      <span id={`extend-${p.id}-${m}`} className="sr-only">
                        {e.text}
                      </span>
                    )}
                    <button
                      type="submit"
                      aria-label={fmt(t.plus, { n: m })}
                      aria-describedby={e.text ? `extend-${p.id}-${m}` : undefined}
                      title={e.text || undefined}
                      data-impact={e.tone}
                      className={buttonClass("secondary", "sm", cn("w-full px-0 tabular-nums sm:px-3", e.tone === "late" && "border-brand-600 text-brand-700", e.tone === "tight" && "border-warning-600 text-warning-600"))}
                    >
                      <span className="sm:hidden">+{m}</span>
                      <span className="hidden sm:inline">{fmt(t.plus, { n: m })}</span>
                    </button>
                  </QuickActionForm>
                );
              })}
              <DialogButton label="" ariaLabel={t.other} title={t.other} icon={<Ellipsis className="size-5 shrink-0" aria-hidden="true" />} variant="secondary" size="sm" className="w-11 shrink-0 gap-0 px-0 pointer-coarse:w-[44px]">
                <ActionForm action={extendProgramme} closeOnSuccess resetOnSuccess>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="end" value={shownEnd} />
                  <p className="mb-3 text-sm text-muted">{impactLine}</p>
                  <TextField label={t.minutes} name="minutes" type="number" inputMode="numeric" min={5} max={600} step={5} required />
                  <SubmitButton>{t.add}</SubmitButton>
                </ActionForm>
              </DialogButton>
            </div>
            {extended && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
                <p className="text-sm font-semibold text-brand-700">{fmt(t.expected, { time: formatTime(extended), late: durationText(minutesBetween(p.officialEnd, extended), locale) })}</p>
                {canReset && (
                  <LockForm action={clearExtension}>
                    <input type="hidden" name="id" value={p.id} />
                    <button type="submit" className={buttonClass("ghost", "sm", "-ml-3")}>
                      {t.reset}
                    </button>
                  </LockForm>
                )}
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
