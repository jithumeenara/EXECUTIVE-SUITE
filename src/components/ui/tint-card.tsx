import type { ReactNode } from "react";
import Link from "next/link";
import { Arrow, Icon, type IconName } from "./icons";
import { statusClass, type Status } from "./status";

/**
 * Large tinted card: the programme on now or next (ഇന്ന്). A tap on the text opens the programme;
 * `actions` are up to two buttons in white boxes below it (വഴി കാണിക്കുക, വിളിക്കുക).
 */
export function NowCard({
  status,
  href,
  kicker,
  title,
  lines,
  actions,
  icon,
  live = false,
}: {
  status: Status;
  icon?: IconName;
  /** On now: a ring spreads from the icon. */
  live?: boolean;
  /** None for a private programme the reader may not open. */
  href?: string;
  kicker: ReactNode;
  title: ReactNode;
  lines?: ReactNode;
  actions?: ReactNode;
}) {
  const inside = (
    <>
        {icon ? (
          <i className={`tint-ic${live ? " is-live" : ""}`} aria-hidden="true">
            <Icon name={icon} />
          </i>
        ) : null}
        <span>
          <small>{kicker}</small>
          <b>{title}</b>
          {lines}
        </span>
        {href ? <Arrow /> : null}
    </>
  );
  return (
    <div className={`tint-card ${statusClass(status)}${icon ? " has-icon" : ""}`}>
      {href ? (
        <Link href={href as "/"} className="press">
          {inside}
        </Link>
      ) : (
        <div className="tint-in">{inside}</div>
      )}
      {actions ? <div className="card-actions">{actions}</div> : null}
    </div>
  );
}

/** Smaller tinted card that asks for an answer, with two answer buttons (പങ്കെടുത്തു / പങ്കെടുത്തില്ല). */
export function AskCard({
  status = "ask",
  href,
  kicker,
  title,
  actions,
}: {
  status?: Status;
  href: string;
  kicker: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`tint-ask ${statusClass(status)}`}>
      <Link href={href} className="press">
        <span>
          <small>{kicker}</small>
          <b>{title}</b>
        </span>
        <Arrow />
      </Link>
      {actions ? <div className="card-actions">{actions}</div> : null}
    </div>
  );
}

/** One tinted line: small kicker and a title (the next programme under the month). */
export function LineCard({ status, href, kicker, title }: { status: Status; href: string; kicker: ReactNode; title: ReactNode }) {
  return (
    <Link href={href} className={`tint-line press ${statusClass(status)}`}>
      <span>
        <small>{kicker}</small>
        <b>{title}</b>
      </span>
      <Arrow />
    </Link>
  );
}
