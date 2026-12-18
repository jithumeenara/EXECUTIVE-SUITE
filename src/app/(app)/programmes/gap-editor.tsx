"use client";

import { useState } from "react";
import { Clock, ExternalLink, LoaderCircle, Route as RouteIcon } from "lucide-react";
import { ActionForm, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { DialogButton } from "@/components/dialog";
import { buttonClass, cn } from "@/components/ui";
import { useOneAtATime } from "@/components/use-one-at-a-time";
import { useLocale, useT } from "@/i18n/client";
import { fmt } from "@/i18n";
import { BREAK_LENGTHS, readRoute, routeKey, teaKey, type Route } from "@/lib/day-gap";
import { durationText } from "@/lib/issue-text";
import { AVERAGE_SPEED_KMH, minutesForKm } from "@/lib/travel-estimate";
import { roadFromGoogle } from "../venues/google-actions";
import { saveGap } from "./gap-actions";

export interface GapEditorProps {
  from: { id: string; title: string };
  to: { id: string; title: string };
  /** Set when there is a road to type: two places and no planned journey. */
  road: { places: string; own: Route | null; estimate: number | null; mapsHref: string | null; /** Both places are on the map and the office has a Google key. */ google: boolean } | null;
  /** Why there is no road to type, if that needs saying. */
  note: "journey" | "noPlace" | null;
  tea: { minutes: number; place: string | null } | null;
}

/** The time between two programmes: km or hours for the road, and a tea break. One popup, one button. */
export function GapEditor(props: GapEditorProps) {
  const t = useT().gap;
  // A new form each time it is opened, from what is stored then.
  const [opened, setOpened] = useState(0);
  return (
    <DialogButton
      label={t.change}
      title={t.title}
      description={`${props.from.title} → ${props.to.title}`}
      icon={<Clock className="size-4 shrink-0" aria-hidden="true" />}
      variant="secondary"
      size="sm"
      onOpen={() => setOpened((n) => n + 1)}
    >
      {opened > 0 && <GapForm key={opened} {...props} />}
    </DialogButton>
  );
}

const CHIP =
  "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line-strong px-1 text-center text-sm font-semibold transition-[background-color,border-color,color] duration-150 ease-out has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-700 has-focus-visible:ring-2 has-focus-visible:ring-brand-100 pointer-coarse:min-h-[44px]";

function GapForm(props: GapEditorProps) {
  // As it was when opened: if the day changes meanwhile, the server sees that and says so.
  const [{ from, to, road, note, tea }] = useState(props);
  const t = useT().gap;
  const locale = useLocale();
  const [pause, setPause] = useState(tea?.minutes ?? 0);
  return (
    <ActionForm action={saveGap} closeOnSuccess>
      <input type="hidden" name="from" value={from.id} />
      <input type="hidden" name="to" value={to.id} />
      <input type="hidden" name="teaWas" value={teaKey(tea)} />
      {road ? <Road road={road} from={from.id} to={to.id} /> : note && <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">{t[note]}</p>}
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-ink-soft">{t.tea}</legend>
        <div className="grid grid-cols-4 gap-2">
          {[0, ...BREAK_LENGTHS].map((m) => (
            <label key={m} className={CHIP}>
              <input type="radio" name="break" value={m} checked={pause === m} onChange={() => setPause(m)} className="sr-only" />
              {m === 0 ? t.none : durationText(m, locale)}
            </label>
          ))}
        </div>
      </fieldset>
      {pause > 0 && <TextField label={t.teaPlace} name="breakPlace" maxLength={120} defaultValue={tea?.place ?? ""} autoComplete="off" />}
      <SubmitButton className="h-12 w-full text-base">{t.save}</SubmitButton>
    </ActionForm>
  );
}

function Road({ road, from, to }: { road: NonNullable<GapEditorProps["road"]>; from: string; to: string }) {
  const t = useT().gap;
  const m = useT().maps;
  const locale = useLocale();
  const { state } = useFormCtx();
  const own = road.own;
  const [km, setKm] = useState(own?.distanceKm?.toString() ?? "");
  const [hours, setHours] = useState(own?.minutes ? String(Math.floor(own.minutes / 60) || "") : "");
  const [minutes, setMinutes] = useState(own?.minutes ? String(own.minutes % 60) : "");
  const [asking, start] = useOneAtATime();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  // Only fills the boxes: the person looks at it and saves it, or changes it first.
  const ask = () =>
    start(async () => {
      const r = await roadFromGoogle(from, to).catch(() => null);
      if (r?.ok) {
        setKm(String(r.km));
        setHours(String(Math.floor(r.minutes / 60) || ""));
        setMinutes(String(r.minutes % 60));
      }
      setSaid(r?.ok ? { ok: true, text: m.roadDone } : { ok: false, text: r?.error ?? m.busy });
    });
  const read = readRoute(km, hours, minutes);
  const route = "route" in read ? read.route : null;
  // What the app will count with, while typing.
  const counts =
    "wrong" in read
      ? null
      : route === null
        ? road.estimate !== null
          ? fmt(t.estimate, { time: durationText(road.estimate, locale) })
          : t.unknown
        : route.minutes === null
          ? fmt(t.byKm, { time: durationText(minutesForKm(route.distanceKm!), locale), speed: AVERAGE_SPEED_KMH })
          : fmt(t.byTime, { time: durationText(route.minutes, locale) });
  const wrong = state.fieldErrors?.km ?? state.fieldErrors?.minutes;
  return (
    <div className="space-y-2">
      <input type="hidden" name="places" value={road.places} />
      <input type="hidden" name="roadWas" value={routeKey(own)} />
      <div className="grid grid-cols-3 gap-3">
        <TextField label={t.km} name="km" inputMode="decimal" maxLength={7} value={km} onChange={(e) => setKm(e.target.value)} autoComplete="off" />
        <TextField label={t.hours} name="hours" inputMode="numeric" maxLength={2} value={hours} onChange={(e) => setHours(e.target.value)} autoComplete="off" />
        <TextField label={t.minutes} name="minutes" inputMode="numeric" maxLength={4} value={minutes} onChange={(e) => setMinutes(e.target.value)} autoComplete="off" />
      </div>
      {road.google && (
        <button type="button" onClick={ask} disabled={asking} aria-busy={asking} className={buttonClass("secondary", "md", "w-full")}>
          {asking ? <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RouteIcon className="size-4 shrink-0" aria-hidden="true" />}
          {asking ? m.finding : m.road}
        </button>
      )}
      <p role="status" className={cn("text-sm font-medium empty:hidden", said?.ok ? "text-ink-soft" : "text-brand-700")}>
        {said?.text ?? ""}
      </p>
      {!wrong && (
        <p aria-live="polite" className="text-sm font-semibold text-ink-soft">
          {counts}
        </p>
      )}
      <p className="text-xs text-muted">{t.hint}</p>
      {road.mapsHref && (
        <a href={road.mapsHref} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-[44px]">
          <ExternalLink className="size-4" aria-hidden="true" />
          {t.maps}
        </a>
      )}
    </div>
  );
}
