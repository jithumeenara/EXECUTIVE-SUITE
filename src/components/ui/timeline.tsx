import type { ReactNode } from "react";
import Link from "next/link";
import { Arrow, Icon, type IconName } from "./icons";
import { StatusIcon, statusClass, type Status } from "./status";

/**
 * The day as a line of programmes (calendar day, ഇന്ന്): time on the left, a coloured dot on the
 * line, a tinted card. `flat` drops the line and dots (the date-grouped programme list).
 */
export function Timeline({ children, flat = false, icons = false }: { children: ReactNode; flat?: boolean; icons?: boolean }) {
  return <div className={flat ? "tl-flat" : icons ? "timeline has-icons" : "timeline"}>{children}</div>;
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
}: {
  href: string;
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
}) {
  return (
    <Link href={href} className={`tl-item ${statusClass(status)}`} aria-label={`${part} ${time}, ${title}, ${place}, ${statusText}`}>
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
        <Arrow />
      </span>
    </Link>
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
