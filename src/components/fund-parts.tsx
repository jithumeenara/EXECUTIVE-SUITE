import Link from "next/link";
import type { Route } from "next";
import { Arrow } from "@/components/ui/icons";
import { statusClass, type Status } from "@/components/ui/status";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import { rupees, type Figures } from "@/lib/fund-sums";
import type { Hold } from "@/lib/work-rules";

// Parts shared by the fund page, the category page and the profile: the large balance, the thin
// bar (spent green, still needed yellow) and three figures. A negative balance is "limit crossed,
// ₹… over", never a minus figure (REBUILD.md 6.4).

export function Balance({ label, figures, t }: { label: string; figures: Pick<Figures, "balance" | "used">; t: Dictionary }) {
  const bal = figures.balance;
  if (bal === null) {
    return (
      <div className="fund-bal">
        <small>{t.fund.used}</small>
        <b>{rupees(figures.used)}</b>
      </div>
    );
  }
  if (bal < 0) {
    return (
      <div className="fund-bal is-over">
        <small>{t.fund.over}</small>
        <b>{fmt(t.fund.overBy, { amount: rupees(bal) })}</b>
      </div>
    );
  }
  return (
    <div className="fund-bal">
      <small>{label}</small>
      <b>{rupees(bal)}</b>
    </div>
  );
}

/** Spent and still needed as parts of the limit (or of what is committed, when there is no limit). */
export function FundBar({ figures }: { figures: Pick<Figures, "limit" | "used" | "spent" | "needed"> }) {
  const base = Math.max(figures.limit ?? 0, figures.used, 1);
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / base) * 100)).toFixed(2)}%`;
  return (
    <div className="fund-bar" aria-hidden="true">
      {figures.spent > 0 ? <i className="st-done" style={{ width: pct(figures.spent) }} /> : null}
      {figures.needed > 0 ? <i className="st-next" style={{ width: pct(figures.needed) }} /> : null}
    </div>
  );
}

export function FundFigures({ figures, limitLabel, t }: { figures: Pick<Figures, "limit" | "spent" | "needed">; limitLabel: string; t: Dictionary }) {
  return (
    <div className="fund-kv">
      <span className="st-done">
        <i aria-hidden="true" />
        {t.fund.spent}
        <b>{rupees(figures.spent)}</b>
      </span>
      <span className="st-next">
        <i aria-hidden="true" />
        {t.fund.needed}
        <b>{rupees(figures.needed)}</b>
      </span>
      <span>
        {limitLabel}
        <b>{figures.limit === null ? t.fund.noLimit : rupees(figures.limit)}</b>
      </span>
    </div>
  );
}

/** The colour of a work: finished green, held too long orange, otherwise moving yellow. */
export const workStatus = (hold: Hold | null): Status => (!hold ? "put" : hold.state);

export function heldText(hold: Hold | null, t: Dictionary) {
  if (!hold) return t.work.states.none;
  if (hold.state === "done") return t.work.states.done;
  return fmt(t.fund.daysHeld, { n: hold.days });
}

/** A work as a tinted card (fund page "needs attention", category page). */
export function WorkCard({ id, name, amount, stage, hold, t }: { id: string; name: string; amount: number; stage: string | null; hold: Hold | null; t: Dictionary }) {
  return (
    <Link href={`/fund/work/${id}` as Route} className={`work-card press ${statusClass(workStatus(hold))}`}>
      <span>
        <span className="wl">
          <b>{name}</b>
          <span className="wm">{rupees(amount)}</span>
        </span>
        <span className="wl">
          <span>{stage ?? t.work.states.none}</span>
          <span className="wg">{heldText(hold, t)}</span>
        </span>
      </span>
      <Arrow />
    </Link>
  );
}
