import type { ReactNode } from "react";
import Link from "next/link";
import { WhereSlot } from "@/components/where-slot";
import { Icon, type IconName } from "./icons";

/**
 * Quiet page header: optional back button or photo on the left, the title (with an optional small
 * part such as the date), something on the right, and optional rows below (search, chips, tabs).
 * The Kerala / Delhi picture stands at the far right of every page (REBUILD.md 9).
 */
export function PageHeader({
  title,
  small,
  leading,
  trailing,
  where = <WhereSlot />,
  children,
}: {
  title: ReactNode;
  small?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Only for the sample page. */
  where?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="head-row">
        {leading}
        <h1>
          {title}
          {small ? <small>{small}</small> : null}
        </h1>
        {trailing}
        {where}
      </div>
      {children}
    </header>
  );
}

export function BackLink({ href, label, close = false }: { href: string; label: string; close?: boolean }) {
  return (
    <Link href={href} className="head-btn head-back press" aria-label={label}>
      <Icon name={close ? "close" : "back"} />
    </Link>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <div className="page-body">{children}</div>;
}

export function SectionTitle({ children, action, className, icon }: { children: ReactNode; action?: ReactNode; className?: string; icon?: IconName }) {
  return (
    <h2 className={className ? `section-title ${className}` : "section-title"}>
      <span>
        {icon ? <Icon name={icon} /> : null}
        {children}
      </span>
      {action}
    </h2>
  );
}

export function Empty({ children, icon }: { children: ReactNode; icon?: IconName }) {
  return (
    <div className="empty">
      {icon ? (
        <i className="empty-ic" aria-hidden="true">
          <Icon name={icon} />
        </i>
      ) : null}
      {children}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="note">{children}</p>;
}
