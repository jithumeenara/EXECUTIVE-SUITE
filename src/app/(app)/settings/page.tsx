import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, KeyRound, MessageCircle, MonitorSmartphone, ScrollText, ShieldCheck, SlidersHorizontal, UserRound, Users, UserSquare2 } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { SYSTEM_ADMINS, requireUser } from "@/lib/authz";
import { ROLE_LABELS, USER_MANAGERS } from "@/lib/permissions";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { ProfileForm } from "./profile-form";
import { StaffPhotoForm } from "./staff-photo-form";
import { TelegramLinkForm, TelegramTestForm } from "./telegram-form";
import { unlinkTelegram } from "./actions";
import { getSetting, getSecret } from "@/server/system-settings";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { ChangePasswordForm, SignOutOtherDevices, TwoFactorSettings } from "./security-forms";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { deviceLabel } from "@/lib/device";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const twoFactorRequired = isTwoFactorRequired(await getTwoFactorPolicy(), user.role);
  const current = await auth.api.getSession({ headers: await headers() });
  const sessions = await prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { updatedAt: "desc" }, take: 20 });
  const contact = (await staffContacts([user.id])).get(user.id) ?? NO_CONTACT;
  const [botUsername, botToken, telegramLink] = await Promise.all([getSetting("telegram.botUsername"), getSecret("telegram.botToken"), prisma.telegramLink.findUnique({ where: { userId: user.id } })]);
  const telegramReady = Boolean(botUsername && botToken);
  const userAdmin = USER_MANAGERS.includes(user.role);
  const systemAdmin = SYSTEM_ADMINS.includes(user.role);
  const links = [
    systemAdmin && { href: "/settings/system", label: "System configuration", desc: "Telegram bot, API keys, organisation name", icon: <SlidersHorizontal className="size-5" /> },
    userAdmin && { href: "/settings/executives", label: "Executives", desc: "Who the schedule is for, their PAs, travel buffer", icon: <UserSquare2 className="size-5" /> },
    userAdmin && { href: "/settings/users", label: "Users and roles", desc: systemAdmin ? "All accounts, roles, reset passwords" : "PA and Executive accounts, reset passwords", icon: <Users className="size-5" /> },
    userAdmin && { href: "/settings/audit", label: "Audit log", desc: "Every change, who made it and when", icon: <ScrollText className="size-5" /> },
  ].filter(Boolean) as { href: string; label: string; desc: string; icon: React.ReactNode }[];

  return (
    <>
      <PageHeader title="Settings" description={`${user.email} · ${ROLE_LABELS[user.role]}`} />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Profile" icon={<UserRound />} />
            <CardBody>
              <div className="space-y-5">
                <StaffPhotoForm userId={user.id} name={user.name} photoVersion={contact.photoVersion} own />
                <ProfileForm name={user.name} email={user.email} phone={contact.phone ?? ""} />
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Telegram" icon={<MessageCircle />} description="Your schedule and alerts in Telegram" />
            <CardBody className="space-y-3 text-sm">
              {!telegramReady ? (
                <p className="text-muted">Telegram is not set up yet. The Global Administrator adds the bot in System configuration.</p>
              ) : telegramLink ? (
                <>
                  <p>
                    Linked{telegramLink.username ? <> to <span className="font-semibold">@{telegramLink.username}</span></> : null} since {formatDateTime(telegramLink.linkedAt)}. In the chat with
                    the bot, type <span className="font-semibold">schedule</span>, <span className="font-semibold">today</span> or <span className="font-semibold">tomorrow</span>. Alerts from the bell are forwarded there (title and a link only).
                  </p>
                  <TelegramTestForm />
                  <form action={unlinkTelegram}>
                    <ConfirmSubmit message="Unlink Telegram? The bot stops sending you messages." variant="secondary">
                      Unlink Telegram
                    </ConfirmSubmit>
                  </form>
                </>
              ) : (
                <>
                  <p className="text-muted">Link once, then ask the bot for any day&apos;s schedule and get your alerts there. Only you can use your link.</p>
                  <TelegramLinkForm />
                </>
              )}
            </CardBody>
          </Card>
          {links.length > 0 && (
            <Card>
              <CardHeader title="Administration" />
              <CardBody className="pt-2">
                <ul className="divide-y divide-line">
                  {links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="flex items-center gap-3 py-3 hover:bg-canvas">
                        <span className="grid size-10 place-items-center rounded-lg bg-brand-50 text-brand-600">{l.icon}</span>
                        <span className="flex-1">
                          <span className="block font-semibold">{l.label}</span>
                          <span className="block text-sm text-muted">{l.desc}</span>
                        </span>
                        <ChevronRight className="size-5 text-muted" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Two-step verification" icon={<ShieldCheck />} description="A code from your phone in addition to your password" />
            <CardBody>
              <TwoFactorSettings enabled={user.twoFactorEnabled} required={twoFactorRequired} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Signed-in devices" icon={<MonitorSmartphone />} description="Sign out anything you do not recognise." />
            <CardBody className="space-y-3">
              <ul className="divide-y divide-line">
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="block font-semibold">{deviceLabel(s.userAgent)}</span>
                      <span className="block break-all text-xs text-muted">
                        {s.ipAddress ?? "unknown address"} · last active {formatDateTime(s.updatedAt)}
                      </span>
                    </span>
                    {s.id === current?.session.id && <Badge tone="success">This device</Badge>}
                  </li>
                ))}
              </ul>
              <SignOutOtherDevices others={sessions.filter((s) => s.id !== current?.session.id).length} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Password" icon={<KeyRound />} />
            <CardBody>
              <ChangePasswordForm />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
