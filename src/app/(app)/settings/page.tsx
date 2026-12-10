import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, KeyRound, ScrollText, ShieldCheck, SlidersHorizontal, UserRound, Users, UserSquare2 } from "lucide-react";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { SYSTEM_ADMINS, canManage, requireUser } from "@/lib/authz";
import { ROLE_LABELS, USER_MANAGERS } from "@/lib/permissions";
import { ProfileForm } from "./profile-form";
import { ChangePasswordForm, TwoFactorSettings } from "./security-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const userAdmin = USER_MANAGERS.includes(user.role);
  const systemAdmin = SYSTEM_ADMINS.includes(user.role);
  const links = [
    systemAdmin && { href: "/settings/system", label: "System configuration", desc: "Telegram bot, API keys, organisation name", icon: <SlidersHorizontal className="size-5" /> },
    canManage(user) && { href: "/settings/executives", label: "Executives", desc: "Who the schedule is for, travel buffer", icon: <UserSquare2 className="size-5" /> },
    userAdmin && { href: "/settings/users", label: "Users and roles", desc: systemAdmin ? "All accounts, roles, reset passwords" : "PA and Executive accounts, reset passwords", icon: <Users className="size-5" /> },
    userAdmin && { href: "/settings/audit", label: "Audit log", desc: "Every change, who made it and when", icon: <ScrollText className="size-5" /> },
  ].filter(Boolean) as { href: string; label: string; desc: string; icon: React.ReactNode }[];

  return (
    <>
      <PageHeader title="Settings" description={`${user.email} · ${ROLE_LABELS[user.role]}`} />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Profile" icon={<UserRound />} />
            <CardBody>
              <ProfileForm name={user.name} email={user.email} />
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
        <div className="space-y-5">
          <Card>
            <CardHeader title="Two-step verification" icon={<ShieldCheck />} description="A code from your phone in addition to your password" />
            <CardBody>
              <TwoFactorSettings enabled={user.twoFactorEnabled} />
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
