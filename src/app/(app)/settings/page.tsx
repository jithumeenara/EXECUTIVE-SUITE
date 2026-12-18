import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { Badge, Card, PageHeader } from "@/components/ui";
import { settingsFor, type SettingsKey } from "@/components/shell/settings-items";
import { SettingsIcon } from "@/components/shell/settings-icon";
import { EVERYONE, requireUser } from "@/lib/authz";
import { loginLabel } from "@/lib/login-name";
import { prisma } from "@/lib/db";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemePicker } from "@/components/theme-picker";
import { getDictionary } from "@/i18n/server";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getSecret, getSetting, getTwoFactorPolicy } from "@/server/system-settings";
import { NO_CONTACT, staffContacts } from "@/server/staff";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).settingsMenu.title };
}

/**
 * Settings home: who is signed in, then every settings section as a list (one row each, the same
 * menu as the desktop side bar). On a phone this is the way into each section.
 */
export default async function SettingsPage() {
  const [user, t] = await Promise.all([requireUser(EVERYONE), getDictionary()]);
  const [policy, contacts, telegram, botUsername, botToken] = await Promise.all([
    getTwoFactorPolicy(),
    staffContacts([user.id]),
    prisma.telegramLink.findUnique({ where: { userId: user.id }, select: { id: true } }),
    getSetting("telegram.botUsername"),
    getSecret("telegram.botToken"),
  ]);
  const contact = contacts.get(user.id) ?? NO_CONTACT;
  const twoFactorRequired = isTwoFactorRequired(policy, user.role);

  // A short status next to a row, so the list itself shows what needs attention.
  const status: Partial<Record<SettingsKey, React.ReactNode>> = {
    security: user.twoFactorEnabled ? <Badge tone="success">{t.settingsMenu.twoStepOn}</Badge> : <Badge tone={twoFactorRequired ? "danger" : "warning"}>{t.settingsMenu.twoStepOff}</Badge>,
    telegram: telegram ? <Badge tone="success">{t.settingsMenu.linked}</Badge> : <Badge>{botUsername && botToken ? t.settingsMenu.notLinked : t.settingsMenu.notSetUp}</Badge>,
  };

  // Who is signed in; a link to the profile, except for a staff login (the office keeps those details).
  const who = (
    <>
      <Avatar userId={user.id} name={user.name} photoVersion={contact.photoVersion} size="lg" className="size-16" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-bold">{user.name}</span>
        <span className="block truncate text-sm text-muted">{loginLabel(user.email)}</span>
        <span className="mt-1.5 inline-block">
          <Badge tone="info">{t.roles[user.role]}</Badge>
        </span>
      </span>
    </>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.settingsMenu.title} />
      <Card className="mb-6">
        {user.staff ? (
          <div className="flex items-center gap-4 p-4 sm:p-5">{who}</div>
        ) : (
          <Link href="/settings/profile" className="flex items-center gap-4 p-4 hover:bg-canvas sm:p-5">
            {who}
            <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
          </Link>
        )}
      </Card>

      {/* This device: language (EN / മ, also here so it is easy to find on a phone) and theme. */}
      <Card className="mb-6 divide-y divide-line">
        <div className="flex items-center justify-between gap-4 p-4 sm:px-5">
          <span className="min-w-0">
            <span className="block font-semibold">{t.lang.label}</span>
            <span className="block text-sm text-muted">{t.lang.hint}</span>
          </span>
          <LanguageToggle />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
          <span className="min-w-0">
            <span className="block font-semibold">{t.theme.label}</span>
            <span className="block text-sm text-muted">{t.theme.hint}</span>
          </span>
          <ThemePicker className="w-full sm:w-auto" />
        </div>
      </Card>

      <div className="space-y-6">
        {settingsFor(user.role, { editExecutives: user.canEditExecutives }, t.settingsMenu).map((group) => (
          <section key={group.id} aria-labelledby={`settings-group-${group.id}`}>
            <h2 id={`settings-group-${group.id}`} className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted">
              {group.title}
            </h2>
            <Card>
              <ul className="divide-y divide-line">
                {group.items.map((item) => (
                  <li key={item.key}>
                    {/* The row is called by its title; the line under it is read as its description. */}
                    <Link href={item.href} aria-labelledby={`settings-${item.key}`} aria-describedby={`settings-${item.key}-desc`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                        <SettingsIcon name={item.key} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span id={`settings-${item.key}`} className="block font-semibold">{item.label}</span>
                        <span id={`settings-${item.key}-desc`} className="block text-sm text-muted">{item.desc}</span>
                        {status[item.key] && <span className="mt-1.5 block sm:hidden">{status[item.key]}</span>}
                      </span>
                      {status[item.key] && <span className="hidden shrink-0 sm:block">{status[item.key]}</span>}
                      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}
