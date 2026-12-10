"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";
import { cn } from "@/components/ui";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { isActive, navFor } from "./nav-items";
import { NavIcon } from "./nav-icon";
import { signOutAction } from "@/app/actions/auth";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.match(/\p{L}/u)?.[0]?.toUpperCase() ?? "")
    .join("");
}

export function AppNav({ name, role, orgName }: { name: string; role: Role; orgName: string }) {
  const pathname = usePathname();
  const items = navFor(role);
  const primary = items.filter((i) => i.primary);
  const moreActive = !primary.some((i) => isActive(pathname, i.href));

  return (
    <>
      {/* Desktop and tablet-landscape sidebar (≥1024 px) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="px-5 pb-6 pt-6">
          <Link href="/" aria-label="Executive Suite home">
            <Logo subtitle={orgName} />
          </Link>
        </div>
        <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3">
          {items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors",
                  active ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-soft hover:bg-canvas",
                )}
              >
                <NavIcon name={item.key} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-canvas text-sm font-bold text-ink-soft">{initials(name)}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{name}</div>
              <div className="truncate text-xs text-muted">{ROLE_LABELS[role]}</div>
            </div>
          </div>
          <form action={signOutAction}>
            <button type="submit" className="mt-1 h-10 w-full rounded-lg text-left text-sm font-medium text-muted hover:bg-canvas hover:text-ink px-3">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Phone and tablet-portrait top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur pt-[env(safe-area-inset-top)] lg:hidden">
        <Link href="/" aria-label="Executive Suite home">
          <Logo subtitle={orgName} />
        </Link>
        <Link href="/settings" aria-label="Your account" className="grid size-10 place-items-center rounded-full bg-canvas text-sm font-bold text-ink-soft">
          {initials(name)}
        </Link>
      </header>

      {/* Phone and tablet-portrait bottom navigation */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-2xl grid-cols-5">
          {[...primary.map((i) => ({ key: i.key, href: i.href, label: i.key === "home" ? "Home" : i.label, active: isActive(pathname, i.href) })),
            { key: "more" as const, href: "/more", label: "More", active: moreActive }].map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold", item.active ? "text-brand-600" : "text-muted")}
              >
                <NavIcon name={item.key} className="size-[22px]" />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
