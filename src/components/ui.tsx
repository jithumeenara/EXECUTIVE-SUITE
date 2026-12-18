// Small, dependency-free UI kit (server-safe: no hooks). Styled after shadcn/ui conventions.
import Link from "next/link";
import { Plus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import type { Tone } from "@/lib/labels";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

// ── Buttons ─────────────────────────────────────────────────
type Variant = "primary" | "secondary" | "ghost" | "danger" | "call";
type Size = "sm" | "md";

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    // A short press (scale 0.97, 150 ms ease-out) tells the person the tap was heard; none with reduced motion.
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100",
    // Phones scale rem down (globals.css), so touch screens get a fixed 44 px minimum height.
    size === "md" ? "h-11 px-4 text-sm pointer-coarse:min-h-[44px]" : "h-9 px-3 text-sm pointer-coarse:min-h-[44px]",
    variant === "primary" && "bg-fill text-white hover:bg-fill-strong",
    variant === "secondary" && "border border-line-strong bg-surface text-ink hover:bg-canvas",
    variant === "ghost" && "text-ink-soft hover:bg-canvas",
    variant === "danger" && "border border-brand-200 bg-surface text-brand-700 hover:bg-brand-50",
    variant === "call" && "border border-success-600/25 bg-success-50 text-success-600 hover:border-success-600/60",
    extra,
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

// ── Surfaces ────────────────────────────────────────────────
export function Card({ className, children, ...props }: ComponentProps<"section">) {
  return (
    <section className={cn("min-w-0 rounded-card border border-line/80 bg-surface shadow-card", className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeader({ title, icon, action, description }: { title: string; icon?: ReactNode; action?: ReactNode; description?: string }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 sm:px-5 sm:pt-5">
      <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-2.5">
        {icon && <span className="text-ink-soft [&>svg]:size-5">{icon}</span>}
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("px-4 pb-4 pt-3 sm:px-5 sm:pb-5", className)}>{children}</div>;
}

// ── Badges ──────────────────────────────────────────────────
const toneClass: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-soft border-line",
  info: "bg-info-50 text-info-600 border-info-50",
  success: "bg-success-50 text-success-600 border-success-50",
  warning: "bg-warning-50 text-warning-600 border-warning-50",
  danger: "bg-brand-50 text-brand-700 border-brand-100",
  brand: "bg-fill text-white border-fill",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", toneClass[tone], className)}>
      {children}
    </span>
  );
}

// ── Page structure ──────────────────────────────────────────
/**
 * The main "add" action of a page: a small round + at the top right on phones, a full button
 * with its label from 640 px. The label is always the accessible name.
 */
export function AddButton({ href, label, variant = "primary" }: { href: string; label: string; variant?: Variant }) {
  return (
    <Link
      href={href}
      title={label}
      className={cn(
        "inline-flex size-[44px] shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold whitespace-nowrap shadow-sm transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none sm:h-11 sm:w-auto sm:rounded-xl sm:px-4 sm:shadow-none",
        variant === "secondary" ? "border border-line-strong bg-surface text-ink hover:bg-canvas" : "bg-fill text-white hover:bg-fill-strong",
      )}
    >
      <Plus className="size-6 shrink-0 sm:size-4" strokeWidth={2.25} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
  add,
  addDialog,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
  /** The page's main "add" link: a small + next to the title on phones. */
  add?: { href: string; label: string } | false | null;
  /** The same place, for an add button that opens a popup. */
  addDialog?: ReactNode;
}) {
  return (
    <header className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 sm:mb-6 sm:flex sm:items-end">
      <div className="min-w-0 sm:mr-auto">
        {back && (
          <Link href={back.href} className="-mt-1.5 inline-flex min-h-8 items-center gap-1 text-sm font-medium text-muted hover:text-ink print:hidden pointer-coarse:-mt-3 pointer-coarse:min-h-[44px]">
            ← {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted sm:text-base">{description}</p>}
      </div>
      {(add || addDialog) && (
        <div className="col-start-2 row-start-1 pt-0.5 sm:order-last sm:pt-0">
          {addDialog || (add && <AddButton href={add.href} label={add.label} />)}
        </div>
      )}
      {actions && <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {description && <p className="max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon, href, tone = "neutral" }: { label: string; value: ReactNode; icon?: ReactNode; href?: string; tone?: "neutral" | "danger" }) {
  const body = (
    <div className="flex items-center gap-3 p-4 sm:p-5">
      {icon && (
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl [&>svg]:size-5", tone === "danger" ? "bg-fill text-white" : "bg-brand-50 text-brand-600")}>{icon}</span>
      )}
      <div className="min-w-0">
        <div className="text-2xl font-bold leading-tight tabular-nums">{value}</div>
        <div className="text-sm leading-snug text-muted">{label}</div>
      </div>
    </div>
  );
  return (
    <Card className={cn(href && "transition-colors hover:border-line-strong")}>
      {href ? (
        <Link href={href} className="block rounded-card">
          {body}
        </Link>
      ) : (
        body
      )}
    </Card>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children?: ReactNode }) {
  const cls = {
    info: "border-info-50 bg-info-50 text-info-600",
    warning: "border-warning-50 bg-warning-50 text-warning-600",
    danger: "border-brand-100 bg-brand-50 text-brand-700",
    success: "border-success-50 bg-success-50 text-success-600",
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-lg border px-4 py-3 text-sm", cls)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && "mt-0.5")}>{children}</div>}
    </div>
  );
}

/** Label/value pair for detail pages. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-line py-2.5 last:border-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words font-medium">{children ?? "—"}</dd>
    </div>
  );
}

/** Horizontal filter chips that scroll on phones. */
export function Chips({ items }: { items: { href: string; label: string; active: boolean; count?: number }[] }) {
  return (
    <nav aria-label="Filters" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors",
            i.active ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-soft hover:border-line-strong",
          )}
        >
          {i.label}
          {i.count !== undefined && <span className="tabular-nums text-xs opacity-80">{i.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-line/70", className)} />;
}
