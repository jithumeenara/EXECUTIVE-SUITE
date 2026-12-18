import type { Metadata } from "next";
import { BellRing, Smartphone } from "lucide-react";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatTime } from "@/lib/time";
import { quietLabel, timeOf } from "@/lib/quiet-hours";
import { fmt } from "@/i18n";
import { shortDate } from "@/i18n/dates";
import { getDictionary, getLocale } from "@/i18n/server";
import { AlertChoicesForm, PushSetup } from "./alert-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).account.alerts.title };
}

/** Settings → Alerts (NTF-02, NTF-03): the person's own quiet hours and channels. Not for staff logins. */
export default async function AlertSettingsPage() {
  const [user, dict, locale] = await Promise.all([requireUser(), getDictionary(), getLocale()]);
  const t = dict.account.alerts;
  const [pref, link, browsers] = await Promise.all([
    prisma.alertPreference.findUnique({ where: { userId: user.id } }),
    prisma.telegramLink.findUnique({ where: { userId: user.id }, select: { id: true } }),
    prisma.pushSubscription.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, select: { id: true, label: true, lastSentAt: true } }),
  ]);
  const range = pref ? quietLabel(pref) : null;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title={t.title} description={range ? fmt(t.now, { range }) : t.none} back={{ href: "/settings", label: dict.account.back }} />
      <Card>
        <CardHeader title={t.quietTitle} icon={<BellRing />} />
        <CardBody>
          <AlertChoicesForm quiet={range !== null} from={timeOf(pref?.quietFrom ?? null)} until={timeOf(pref?.quietUntil ?? null)} telegram={pref?.telegram ?? true} push={pref?.push ?? true} linked={link !== null} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t.browsersTitle} icon={<Smartphone />} description={t.browsersDesc} />
        <CardBody>
          <PushSetup browsers={browsers.map((b) => ({ id: b.id, label: b.label, last: b.lastSentAt ? `${shortDate(b.lastSentAt, locale)} ${formatTime(b.lastSentAt)}` : null }))} />
        </CardBody>
      </Card>
    </div>
  );
}
