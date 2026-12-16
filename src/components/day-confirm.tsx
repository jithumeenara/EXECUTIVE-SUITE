import { CheckCheck, History } from "lucide-react";
import { confirmDay } from "@/app/(app)/programmes/confirm-actions";
import { QuickActionForm } from "@/components/form";
import { Badge, buttonClass } from "@/components/ui";
import { canFillDay } from "@/lib/day-people";
import { formatTime, todayKey } from "@/lib/time";
import { shortDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";
import type { DayConfirmationView } from "@/server/day-confirmation";

/** Beside the date: the office confirmed this day, or it changed since. Nothing while it is open. */
export async function ConfirmBadge({ state }: { state: DayConfirmationView["state"] }) {
  if (state === "open") return null;
  const t = dictionaryFor(await getLocale()).confirm;
  return state === "confirmed" ? (
    <Badge tone="success">
      <CheckCheck className="size-3.5" aria-hidden="true" />
      {t.badge}
    </Badge>
  ) : (
    <Badge tone="warning">
      <History className="size-3.5" aria-hidden="true" />
      {t.badgeChanged}
    </Badge>
  );
}

/**
 * Under the list, after looking through it: the one button that confirms the day, then who did and
 * when. Changed since: it says so and can be confirmed again. A day that has passed has no button.
 */
export async function ConfirmDay({
  confirmation: { state, fingerprint, by, at },
  executiveId,
  date,
  canManage,
  clashes,
  ask = true,
}: {
  confirmation: DayConfirmationView;
  executiveId: string;
  date: string;
  canManage: boolean;
  /** Clashes left, as this page shows them: the button says so and sends the number. */
  clashes: number;
  /** False: never ask for the first time here (Today), only show what was confirmed. */
  ask?: boolean;
}) {
  const locale = await getLocale();
  const t = dictionaryFor(locale).confirm;
  const today = todayKey();
  const button = state !== "confirmed" && (ask || state === "changed") && canManage && fingerprint !== null && date >= today && canFillDay(date, today);
  if (state === "open" && !button) return null;
  return (
    <div className="space-y-2 border-t border-line pt-3">
      {state !== "open" && at && (
        <p className="break-words text-center text-sm text-muted">
          <span className={state === "confirmed" ? "font-semibold text-success-600" : "font-semibold text-warning-600"}>{state === "confirmed" ? t.confirmed : t.changed}</span>
          {" · "}
          {by && `${by}, `}
          {shortDay(at, locale)}, {formatTime(at)}
        </p>
      )}
      {button && (
        <QuickActionForm action={confirmDay}>
          <input type="hidden" name="executive" value={executiveId} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="shown" value={fingerprint} />
          <input type="hidden" name="clashes" value={clashes} />
          <button className={buttonClass("secondary", "md", "w-full")}>{state === "changed" ? t.again : clashes > 0 ? t.anyway : t.confirm}</button>
        </QuickActionForm>
      )}
    </div>
  );
}
