import type { Metadata } from "next";
import { headers } from "next/headers";
import { KeyRound, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { auth } from "@/lib/auth";
import { EVERYONE, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { deviceLabel } from "@/lib/device";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { ChangePasswordForm, SignOutOtherDevices, TwoFactorSettings } from "../security-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).account.security.title };
}

export default async function SecuritySettingsPage() {
  const [user, dict, locale] = await Promise.all([requireUser(EVERYONE), getDictionary(), getLocale()]);
  const t = dict.account.security;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const [policy, current, sessions] = await Promise.all([
    getTwoFactorPolicy(),
    auth.api.getSession({ headers: await headers() }),
    prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { updatedAt: "desc" }, take: 20, select: { id: true, userAgent: true, ipAddress: true, updatedAt: true } }),
  ]);
  const twoFactorRequired = isTwoFactorRequired(policy, user.role);
  const others = sessions.filter((s) => s.id !== current?.session.id).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.title} description={t.desc} back={{ href: "/settings", label: dict.account.back }} />
      <div className="space-y-5">
        <Card>
          <CardHeader
            title={t.twoStepTitle}
            icon={<ShieldCheck />}
            description={t.twoStepDesc}
            action={user.twoFactorEnabled ? <Badge tone="success">{t.on}</Badge> : <Badge tone={twoFactorRequired ? "danger" : "warning"}>{t.off}</Badge>}
          />
          <CardBody>
            <TwoFactorSettings enabled={user.twoFactorEnabled} required={twoFactorRequired} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t.passwordTitle} icon={<KeyRound />} description={t.passwordDesc} />
          <CardBody>
            <ChangePasswordForm />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t.devicesTitle} icon={<MonitorSmartphone />} description={t.devicesDesc} />
          <CardBody className="space-y-3">
            <ul className="divide-y divide-line">
              {sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block font-semibold">{deviceLabel(s.userAgent)}</span>
                    <span className="block break-all text-xs text-muted">
                      {s.ipAddress ?? t.unknownAddress} · {fmt(t.lastActive, { when: dt(s.updatedAt) })}
                    </span>
                  </span>
                  {s.id === current?.session.id && <Badge tone="success">{t.thisDevice}</Badge>}
                </li>
              ))}
            </ul>
            <SignOutOtherDevices others={others} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
