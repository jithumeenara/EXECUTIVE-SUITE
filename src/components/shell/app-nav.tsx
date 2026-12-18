"use client";

import Link from "next/link";
import { ArrowLeft, Bell as BellIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";
import { cn } from "@/components/ui";
import type { Role } from "@/lib/roles";
import { isActive, navFor } from "./nav-items";
import { NavIcon } from "./nav-icon";
import { isSettingsPath, settingsFor } from "./settings-items";
import { SettingsIcon } from "./settings-icon";
import { Avatar } from "@/components/avatar";
import { LockForm } from "@/components/form";
import { clearOfflineDay } from "@/components/offline-day";
import { AccountMenu } from "./account-menu";
import { signOutAction } from "@/app/actions/auth";
import { LanguageToggle } from "@/components/language-toggle";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n";


function Bell({ unread, active }: { unread: number; active: boolean }) {
  const t = useT();
  const label = unread ? fmt(t.common.notificationsUnread, { count: unread }) : t.common.notifications;
  return (
    <Link
      href="/notifications"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn("relative grid size-10 shrink-0 place-items-center rounded-full pointer-coarse:size-[44px]", active ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-canvas")}
    >
      <BellIcon className="size-5" aria-hidden="true" strokeWidth={1.9} />
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-fill px-1 text-[11px] font-bold leading-none text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

const COLS: Record<number, string> = { 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" };

function SideLink({ href, active, icon, label, small = false }: { href: string; active: boolean; icon: React.ReactNode; label: string; small?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 font-medium transition-colors",
        small ? "h-9 text-sm" : "h-11 text-[15px]",
        active ? "bg-brand-50 font-semibold text-brand-700" : small ? "text-muted hover:bg-canvas hover:text-ink" : "text-ink-soft hover:bg-canvas",
      )}
    >
      {icon}
      {label}
    </Link>
  );
}

export function AppNav({ userId, name, role, orgName, unread = 0, photoVersion = null, editExecutives = false, todayOnly = false }: { userId: string; name: string; role: Role; orgName: string; unread?: number; photoVersion?: number | null; editExecutives?: boolean; todayOnly?: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const items = navFor(role, { todayOnly });
  const primary = items.filter((i) => i.primary);
  const secondary = items.filter((i) => !i.primary);
  const moreActive = !primary.some((i) => isActive(pathname, i.href));
  // In Settings the side bar swaps the main menu for the Settings menu (with a way back).
  const inSettings = isSettingsPath(pathname);

  return (
    <>
      {/* Desktop and tablet-landscape sidebar (≥1024 px) */}
      <aside className="print:hidden fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex items-start justify-between gap-2 px-5 pb-6 pt-6">
          <Link href="/" aria-label={t.common.appHome} className="min-w-0">
            <Logo subtitle={orgName} />
          </Link>
          <Bell unread={unread} active={isActive(pathname, "/notifications")} />
        </div>
        {inSettings ? (
          <nav aria-label={t.settingsMenu.title} className="flex-1 overflow-y-auto px-3">
            <Link href="/" className="mb-3 flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted hover:bg-canvas hover:text-ink">
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t.common.backToApp}
            </Link>
            <Link
              href="/settings"
              aria-current={pathname === "/settings" ? "page" : undefined}
              className={cn("mb-2 block rounded-lg px-3 py-1.5 text-lg font-bold tracking-tight", pathname === "/settings" ? "text-brand-700" : "text-ink hover:bg-canvas")}
            >
              {t.settingsMenu.title}
            </Link>
            {settingsFor(role, { editExecutives }, t.settingsMenu).map((group) => (
              <div key={group.id} className="mb-4">
                <p id={`side-settings-${group.id}`} className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  {group.title}
                </p>
                <ul className="space-y-1" aria-labelledby={`side-settings-${group.id}`}>
                  {group.items.map((item) => {
                    const active = isActive(pathname, item.href);
                    return (
                      <li key={item.key}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors",
                            active ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-soft hover:bg-canvas",
                          )}
                        >
                          <SettingsIcon name={item.key} />
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        ) : (
          <nav aria-label={t.nav.main} className="flex-1 overflow-y-auto px-3">
            {/* The main places first, the rest under a quiet "More" heading. */}
            <ul className="space-y-1">
              {primary.map((item) => (
                <li key={item.key}>
                  <SideLink href={item.href} active={isActive(pathname, item.href)} icon={<NavIcon name={item.key} />} label={t.nav[item.key]} />
                </li>
              ))}
            </ul>
            <p id="side-more" className="px-3 pb-1 pt-6 text-xs font-semibold uppercase tracking-wider text-muted">
              {t.nav.more}
            </p>
            <ul className="space-y-0.5" aria-labelledby="side-more">
              {secondary.map((item) => (
                <li key={item.key}>
                  <SideLink small href={item.href} active={isActive(pathname, item.href)} icon={<NavIcon name={item.key} className="size-[18px]" />} label={t.nav[item.key]} />
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <Avatar userId={userId} name={name} photoVersion={photoVersion} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{name}</div>
              <div className="truncate text-xs text-muted">{t.roles[role]}</div>
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 px-1">
            <LockForm action={signOutAction}>
              <button type="submit" onClick={() => clearOfflineDay()} className="h-10 rounded-lg px-2 text-left text-sm font-medium text-muted hover:bg-canvas hover:text-ink">
                {t.common.signOut}
              </button>
            </LockForm>
            <LanguageToggle />
          </div>
        </div>
      </aside>

      {/* Phone and tablet-portrait top bar */}
      <header className="print:hidden sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur pt-[env(safe-area-inset-top)] lg:hidden">
        <Link href="/" aria-label={t.common.appHome} className="min-w-0">
          <Logo subtitle={orgName} />
        </Link>
        <div className="flex shrink-0 items-center gap-0.5">
          <LanguageToggle compact className="mr-0.5" />
          <Bell unread={unread} active={isActive(pathname, "/notifications")} />
          <AccountMenu userId={userId} name={name} roleLabel={t.roles[role]} photoVersion={photoVersion} />
        </div>
      </header>

      {/* Phone and tablet-portrait bottom navigation */}
      <nav
        aria-label={t.nav.main}
        className="print:hidden fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className={cn("mx-auto grid max-w-2xl", COLS[primary.length + 1] ?? "grid-cols-5")}>
          {[...primary.map((i) => ({ key: i.key, href: i.href, label: i.key === "programmes" ? t.nav.programmesShort : t.nav[i.key], active: isActive(pathname, i.href) })),
            { key: "more" as const, href: "/more", label: t.nav.more, active: moreActive }].map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold transition-[color,transform] duration-150 ease-out active:scale-[0.96] motion-reduce:transform-none",
                  item.active ? "text-brand-600" : "text-muted",
                )}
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
