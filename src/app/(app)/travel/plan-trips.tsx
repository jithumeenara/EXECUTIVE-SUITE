import { Route } from "lucide-react";
import { QuickActionForm } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { gapKey } from "@/lib/conflicts";
import { tripDrafts } from "@/lib/auto-trips";
import { todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import type { DayPlan } from "@/server/day-plan";
import { planDayTrips } from "./auto-trip-actions";

/** Under the day plan, for the office: plan a car trip for every gap that has none (TRV-01). Today or later only. */
export async function PlanTrips({ plan, executiveId, date }: { plan: DayPlan; executiveId: string; date: string }) {
  if (date < todayKey()) return null;
  const { drafts, unknown } = tripDrafts(plan.analysis.programmes, plan.analysis.gaps, plan.estimates);
  if (drafts.length === 0) return null;
  const t = (await getDictionary()).travel.auto;
  return (
    <div className="rounded-xl border border-line bg-canvas p-3 text-sm">
      <QuickActionForm action={planDayTrips} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="executiveId" value={executiveId} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="pairs" value={drafts.map((d) => gapKey(d.fromId, d.toId)).join(",")} />
        <button type="submit" className={buttonClass("primary", "sm")}>
          <Route className="size-4" aria-hidden="true" /> {drafts.length === 1 ? t.one : fmt(t.many, { n: drafts.length })}
        </button>
      </QuickActionForm>
      <p className="mt-2 leading-relaxed text-muted">{t.hint}</p>
      {unknown > 0 && <p className="mt-1 text-muted">{unknown === 1 ? t.oneUnknown : fmt(t.unknown, { n: unknown })}</p>}
    </div>
  );
}
