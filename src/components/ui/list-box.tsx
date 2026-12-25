import type { ReactNode } from "react";
import Link from "next/link";
import { Arrow, Icon, IconTile, type IconName, type Tone } from "./icons";
import { StatusDot, type Status } from "./status";

/** A box of rows with lines between them (നാളെ, answers on ഇന്ന്). `spaced`: every row a card of its own, with air between (settings, കൂടുതൽ). */
export function ListBox({ children, small = false, spaced = false, className = "" }: { children: ReactNode; small?: boolean; spaced?: boolean; className?: string }) {
  return <div className={`list-box${small ? " small-rows" : ""}${spaced ? " spaced" : ""} ${className}`}>{children}</div>;
}

export function ListRow({ href, icon, tone, photo, dot, title, note }: { /** Shown in place of the icon. */ photo?: string | null; href: string; icon?: IconName; /** With a tone the icon stands on a light tile. */ tone?: Tone; dot?: Status; title: ReactNode; note?: ReactNode }) {
  return (
    <Link href={href} className="list-row">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
        <img src={photo} alt="" className="row-face" loading="lazy" />
      ) : icon ? tone ? <IconTile name={icon} tone={tone} /> : <Icon name={icon} /> : null}
      {dot ? <StatusDot status={dot} /> : null}
      <span>
        {title}
        {note ? <small>{note}</small> : null}
      </span>
      <Arrow />
    </Link>
  );
}
