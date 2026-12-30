import type { ReactNode } from "react";
import Link from "next/link";
import { Arrow, Icon, type IconName } from "./icons";
import { DayProgress } from "@/components/day-progress";
import type { Span } from "@/lib/day-progress";
import { StatusIcon, statusClass, type Status } from "./status";

/**
 * The day as a line of programmes (calendar day, ഇന്ന്): time on the left, a coloured dot on the
 * line, a tinted card. `flat` drops the line and dots (the date-grouped programme list).
 */
export function Timeline({ children, flat = false, icons = false, live = false }: { children: ReactNode; flat?: boolean; icons?: boolean; /** Today: a green mark shows how far the day has come. */ live?: boolean }) {
  return <div className={flat ? "tl-flat" : icons ? "timeline has-icons" : "timeline"}>{live ? <DayProgress /> : null}{children}</div>;
}

export function TimelineItem({
  href,
  status,
  time,
  part,
  title,
  place,
  statusText,
  flat = false,
  icon,
  span,
  mark,
}: {
  /** Without one (a private programme of somebody else) the row opens nothing. */
  href?: string;
  status: Status;
  /** "6:00" (12-hour clock) */
  time: string;
  /** "വൈകിട്ട്" / "evening" */
  part: string;
  title: string;
  place: string;
  statusText: string;
  flat?: boolean;
  /** Stands on the line in place of the dot (ഇന്ന്). */
  icon?: IconName;
  /** From when to when it takes the member up: the green mark stops here meanwhile. */
  span?: Span;
  /** A moving picture over the end of the card (late, or a time that looks wrong). */
  mark?: ReactNode;
}) {
  const inside = (
    <>
      <time>
        {time}
        <small>{part}</small>
      </time>
      {flat ? null : icon ? (
        <i className="tl-dot tl-mark" aria-hidden="true">
          <Icon name={icon} />
        </i>
      ) : (
        <i className="tl-dot" aria-hidden="true" />
      )}
      <span className="tl-card">
        <span>
          <b>{title}</b>
          <span className="tl-line">
            {place ? <em>{place}</em> : null}
            <span className="tl-status">
              <StatusIcon status={status} />
              {statusText}
            </span>
          </span>
        </span>
        {href ? <Arrow /> : null}
      </span>
    </>
  );
  const row = { "data-span": span?.join("-"), className: `tl-item ${statusClass(status)}` };
  return (
    <>
    {href ? (
      <Link href={href as "/"} {...row} aria-label={[`${part} ${time}`, title, place, statusText].filter(Boolean).join(", ")}>
        {inside}
      </Link>
    ) : (
      <div {...row}>{inside}</div>
    )}
    {mark ? <div className="tl-marks">{mark}</div> : null}
    </>
  );
}

/** Date above a group of programmes in the list ("24/12/2026 · വ്യാഴം · ഇന്ന്"). */
export function DateHead({ date, rest, today = false }: { date: string; rest: string; today?: boolean }) {
  return (
    <p className={`date-head${today ? " today" : ""}`}>
      <b>{date}</b> · {rest}
    </p>
  );
}
