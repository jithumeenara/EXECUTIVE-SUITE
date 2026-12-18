"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2, CircleHelp, LoaderCircle, OctagonAlert, Plus, TriangleAlert } from "lucide-react";
import { ActionForm, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { DialogButton } from "@/components/dialog";
import { cn } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { durationText } from "@/lib/issue-text";
import { QUICK_LENGTHS, quickSlot, type SlotTone } from "@/lib/quick-add";
import { quickAddProgramme } from "./actions";
import { VenueField } from "./venue-field";
import { KindChoice, useKind } from "./kind-choice";

export interface QuickAddProps {
  executive: { id: string; name: string };
  /** Shown above the form when the office has more than one executive. */
  showName: boolean;
  venues: { value: string; label: string }[];
  /** The day and time offered first, and today (no earlier day can be chosen). */
  date: string;
  start: string;
  today: string;
  label: string;
  /** The office has a Google Maps key: a new place can be found by its name. */
  google: boolean;
  /** Length offered first (System configuration → Travel, one of the quick lengths). */
  minutes?: number;
}

/**
 * "Add programme" as a popup: what, where, when. It says at once whether the time fits that day.
 * Everything else (contacts, notice, status) is in the full form.
 */
export function QuickAdd(props: QuickAddProps) {
  const t = useT().quickAdd;
  const router = useRouter();
  // Made when first opened and kept while it is closed by mistake; a new one after each save.
  const [form, setForm] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <DialogButton
      label={<span className="sr-only sm:not-sr-only">{props.label}</span>}
      title={t.title}
      description={props.showName ? props.executive.name : undefined}
      icon={<Plus className="size-6 shrink-0 sm:size-4" strokeWidth={2.25} aria-hidden="true" />}
      className="max-sm:size-[44px] max-sm:rounded-full! max-sm:px-0! max-sm:shadow-sm"
      onOpen={() => setOpen(true)}
    >
      {open && (
        <QuickForm
          key={form}
          {...props}
          onSaved={(date) => {
            setOpen(false);
            setForm((n) => n + 1);
            // Added to another day than the one on the screen: go and show it there.
            if (date !== props.date) router.push(`/calendar?view=day&date=${date}&exec=${props.executive.id}`);
          }}
        />
      )}
    </DialogButton>
  );
}

interface Check {
  tone: SlotTone;
  others: { title: string; time: string; cancelled: boolean }[];
  texts: { title: string; detail: string }[];
  leave: string[];
}

function QuickForm({ executive, venues, google, date: firstDate, start, today, minutes = 60, onSaved }: QuickAddProps & { onSaved: (date: string) => void }) {
  const t = useT().quickAdd;
  const locale = useLocale();
  const [date, setDate] = useState(firstDate);
  const [time, setTime] = useState(start);
  const [length, setLength] = useState<number>((QUICK_LENGTHS as readonly number[]).includes(minutes) ? minutes : 60);
  const [venueId, setVenueId] = useState("");
  const kind = useKind("OFFICIAL", true);
  const slot = quickSlot(date, time, length);
  const past = date !== "" && date < today;
  const query = slot && !past ? new URLSearchParams({ executiveId: executive.id, start: slot.start, end: slot.end, ...(venueId ? { venueId } : {}) }).toString() : null;
  // The answer is shown only for the question it belongs to, so an older one never stands in for it.
  const [answer, setAnswer] = useState<{ query: string; check: Check | null } | null>(null);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/programmes/check?${query}`, { signal: controller.signal, cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<Check>) : null))
        .catch(() => null)
        .then((check) => {
          if (!controller.signal.aborted) setAnswer({ query, check });
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  const ready = answer !== null && answer.query === query ? answer : null;

  return (
    <ActionForm action={quickAddProgramme} closeOnSuccess onSuccess={() => onSaved(date)}>
      <input type="hidden" name="executiveId" value={executive.id} />
      <TextField label={t.name} name="title" required maxLength={200} placeholder={t.namePlaceholder} autoComplete="off" onChange={(e) => kind.guess(e.currentTarget.value)} />
      <KindChoice value={kind.kind} onPick={kind.pick} />
      <VenueField
        venues={venues}
        defaultValue=""
        onChange={setVenueId}
        google={google}
        text={{ label: t.place, choose: t.placeLater, search: t.searchPlace, placeholder: t.searchPlace, none: t.noPlace, one: t.onePlace, many: t.places }}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t.day} name="date" type="date" required min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        <TextField label={t.start} name="time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-ink-soft">{t.length}</legend>
        <div className="grid grid-cols-3 gap-2">
          {QUICK_LENGTHS.map((m) => (
            <label
              key={m}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line-strong px-1 text-center text-sm font-semibold transition-[background-color,border-color,color] duration-150 ease-out has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-700 has-focus-visible:ring-2 has-focus-visible:ring-brand-100 pointer-coarse:min-h-[44px]"
            >
              <input type="radio" name="minutes" value={m} checked={length === m} onChange={() => setLength(m)} className="sr-only" />
              {m === 90 ? t.oneAndHalf : durationText(m, locale)}
            </label>
          ))}
        </div>
      </fieldset>
      <div aria-live="polite" className="min-h-12">
        {past ? (
          <p className="rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-semibold text-brand-700">{t.past}</p>
        ) : !query ? null : !ready ? (
          <p className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted">
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {t.checking}
          </p>
        ) : ready.check ? (
          <Answer check={ready.check} />
        ) : (
          <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">{t.checkFailed}</p>
        )}
      </div>
      <Anyway clash={ready?.check?.tone === "clash"} />
      <div className="space-y-1">
        <SubmitButton className="h-12 w-full text-base">{t.add}</SubmitButton>
        <Link href={`/programmes/new?date=${date}&exec=${executive.id}`} className="flex min-h-11 items-center justify-center text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-[44px]">
          {t.more}
        </Link>
      </div>
    </ActionForm>
  );
}

const LOOK: Record<SlotTone, { cls: string; icon: typeof CheckCircle2 }> = {
  ok: { cls: "bg-success-50 text-success-600", icon: CheckCircle2 },
  tight: { cls: "bg-warning-50 text-warning-600", icon: TriangleAlert },
  clash: { cls: "bg-brand-50 text-brand-700", icon: OctagonAlert },
  unknown: { cls: "bg-canvas text-ink-soft", icon: CircleHelp },
};

/** Green, amber or red in one line, why, and what else is on that day. */
function Answer({ check }: { check: Check }) {
  const t = useT().quickAdd;
  const { cls, icon: Icon } = LOOK[check.tone];
  const headline = check.others.every((o) => o.cancelled) ? t.free : t[check.tone];
  return (
    <div className={cn("rounded-xl px-3 py-2.5 text-sm", cls)}>
      <p className="flex items-center gap-2 font-semibold">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {headline}
      </p>
      {check.texts.map((x) => (
        <p key={x.title} className="mt-1 pl-6">
          {x.title}
        </p>
      ))}
      {check.tone !== "clash" &&
        check.leave.map((l) => (
          <p key={l} className="mt-1 pl-6 font-semibold">
            {l}
          </p>
        ))}
      {check.others.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-current/10 pt-2 text-ink-soft" aria-label={t.thatDay}>
          {check.others.map((o, i) => (
            <li key={i} className={cn("flex gap-2", o.cancelled && "text-muted line-through")}>
              <span className="shrink-0 font-semibold tabular-nums">{o.time}</span>
              <span className="min-w-0 break-words">{o.title}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Only after a clash: saving it on purpose needs a reason (the server checks this again). */
function Anyway({ clash }: { clash: boolean }) {
  const t = useT().quickAdd;
  const { state } = useFormCtx();
  if (!clash && !state.fieldErrors?.conflictReason) return null;
  return (
    <div className="space-y-3 rounded-xl border border-brand-200 p-3">
      <label className="flex min-h-8 items-center gap-2.5 text-sm font-semibold pointer-coarse:min-h-[44px]">
        <input type="checkbox" name="conflictAck" className="size-5 shrink-0 accent-fill" />
        {t.anyway}
      </label>
      <TextField label={t.reason} name="conflictReason" maxLength={300} hint={t.reasonHint} autoComplete="off" />
    </div>
  );
}
