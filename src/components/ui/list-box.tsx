import type { ReactNode } from "react";
import Link from "next/link";
import { Arrow, Icon, type IconName } from "./icons";
import { StatusDot, type Status } from "./status";

/** A box of rows with lines between them (കൂടുതൽ, നാളെ, answers on ഇന്ന്). */
export function ListBox({ children, small = false, className = "" }: { children: ReactNode; small?: boolean; className?: string }) {
  return <div className={`list-box${small ? " small-rows" : ""} ${className}`}>{children}</div>;
}

export function ListRow({ href, icon, dot, title, note }: { href: string; icon?: IconName; dot?: Status; title: ReactNode; note?: ReactNode }) {
  return (
    <Link href={href} className="list-row">
      {icon ? <Icon name={icon} /> : null}
      {dot ? <StatusDot status={dot} /> : null}
      <span>
        {title}
        {note ? <small>{note}</small> : null}
      </span>
      <Arrow />
    </Link>
  );
}
