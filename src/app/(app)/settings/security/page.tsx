import type { Metadata } from "next";
import { headers } from "next/headers";
import { KeyRound, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { auth } from "@/lib/auth";
import { EVERYONE, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { deviceLabel } from "@/lib/device";
import { formatDateTime } from "@/lib/time";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { ChangePasswordForm, SignOutOtherDevices, TwoFactorSettings } from "../security-forms";

export const metadata: Metadata = { title: "Sign-in and security" };

export default async function SecuritySettingsPage() {
  const user = await requireUser(EVERYONE);
  const [policy, current, sessions] = await Promise.all([
    getTwoFactorPolicy(),
    auth.api.getSession({ headers: await headers() }),
    prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { updatedAt: "desc" }, take: 20, select: { id: true, userAgent: true, ipAddress: true, updatedAt: true } }),
  ]);
  const twoFactorRequired = isTwoFactorRequired(policy, user.role);
  const others = sessions.filter((s) => s.id !== current?.session.id).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Sign-in and security" description="Your password, two-step verification and the devices signed in to your account." back={{ href: "/settings", label: "Settings" }} />
      <div className="space-y-5">
        <Card>
          <CardHeader
            title="Two-step verification"
            icon={<ShieldCheck />}
            description="A code from your phone in addition to your password"
            action={user.twoFactorEnabled ? <Badge tone="success">On</Badge> : <Badge tone={twoFactorRequired ? "danger" : "warning"}>Off</Badge>}
          />
          <CardBody>
            <TwoFactorSettings enabled={user.twoFactorEnabled} required={twoFactorRequired} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Password" icon={<KeyRound />} description="Changing it signs you out on your other devices." />
          <CardBody>
            <ChangePasswordForm />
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
            <SignOutOtherDevices others={others} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
