"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { ActionForm, useFormCtx } from "@/components/form";
import { DialogButton } from "@/components/dialog";
import { cn } from "@/components/ui";
import { useT } from "@/i18n/client";
import { chooseDayDriver } from "./day-driver-actions";

export interface DayDriverEditorProps {
  executiveId: string;
  date: string;
  /** Under the title: which day. */
  description: string;
  drivers: { id: string; name: string }[];
  /** The driver of this day as the page shows it: an id, "none" (nobody), or "" (not chosen). */
  was: string;
  /** A usual driver is set: a tap changes one day, unless the person says every day. */
  hasUsual: boolean;
  /** A day that is over is corrected by itself only. */
  mayEveryDay: boolean;
  /** May add somebody to the staff list. */
  addsStaff: boolean;
}

/** Who drives: one tap on a name saves it, for this day or from this day on. */
export function DayDriverEditor(props: DayDriverEditorProps) {
  const t = useT().dayDriver;
  const [opened, setOpened] = useState(0);
  return (
    <DialogButton
      label={props.was === "" ? t.choose : t.change}
      ariaLabel={props.was === "" ? t.chooseFull : t.changeFull}
      title={t.title}
      description={props.description}
      variant="secondary"
      size="sm"
      className="shrink-0"
      onOpen={() => setOpened((n) => n + 1)}
    >
      {opened > 0 && <DriverForm key={opened} {...props} />}
    </DialogButton>
  );
}

function DriverForm(props: DayDriverEditorProps) {
  // As it was when opened: a change by somebody else meanwhile is seen by the server.
  const [{ executiveId, date, drivers, was, hasUsual, mayEveryDay, addsStaff }] = useState(props);
  const t = useT().dayDriver;
  const [every, setEvery] = useState(mayEveryDay && !hasUsual);
  return (
    <ActionForm action={chooseDayDriver} closeOnSuccess>
      <input type="hidden" name="executive" value={executiveId} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="was" value={was} />
      <input type="hidden" name="every" value={every ? "1" : "0"} />
      {mayEveryDay && drivers.length > 0 && (
        <div role="group" aria-label={t.how} className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" aria-pressed={every === v} onClick={() => setEvery(v)} className={cn("min-h-11 rounded-lg px-2 text-sm font-semibold pointer-coarse:min-h-[44px]", every === v ? "bg-surface text-ink shadow-sm" : "text-muted")}>
              {v ? t.everyDay : t.oneDay}
            </button>
          ))}
        </div>
      )}
      {drivers.length === 0 ? (
        <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">{t.nobody}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {drivers.map((d) => (
            <Choice key={d.id} value={d.id} label={d.name} on={was === d.id} />
          ))}
          <Choice value="none" label={t.noDriver} on={was === "none"} quiet />
        </ul>
      )}
      {addsStaff && (
        <Link href="/settings/staff" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-[44px]">
          {t.notListed}
        </Link>
      )}
    </ActionForm>
  );
}

function Choice({ value, label, on, quiet }: { value: string; label: string; on: boolean; quiet?: boolean }) {
  const { pending } = useFormCtx();
  const [tapped, setTapped] = useState(false);
  return (
    <li>
      <button type="submit" name="driver" value={value} disabled={pending} aria-pressed={on} onClick={() => setTapped(true)} className={cn("flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-canvas disabled:opacity-60", quiet ? "text-ink-soft" : "font-semibold")}>
        <span className="min-w-0 flex-1 break-words">{label}</span>
        {pending && tapped ? <LoaderCircle className="size-5 shrink-0 animate-spin text-muted motion-reduce:animate-none" aria-hidden="true" /> : on && <Check className="size-5 shrink-0 text-success-600" aria-hidden="true" />}
      </button>
    </li>
  );
}
