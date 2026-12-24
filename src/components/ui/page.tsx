import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "./icons";

/**
 * Quiet page header: optional back button or photo on the left, the title (with an optional small
 * part such as the date), something on the right, and optional rows below (search, chips, tabs).
 */
export function PageHeader({
  title,
  small,
  leading,
  trailing,
  children,
}: {
  title: ReactNode;
  small?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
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

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <h2 className={className ? `section-title ${className}` : "section-title"}>
      <span>{children}</span>
      {action}
    </h2>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="note">{children}</p>;
}
