import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { getSecret, getSetting } from "@/server/system-settings";
import { cancelTelegramRequest, unlinkTelegram } from "../actions";
import { TelegramLinkForm, TelegramRequestForm } from "../telegram-form";
import { TelegramLanguageForm } from "@/components/telegram-language";
import { accountLang } from "@/lib/tg-lang";
import { saveTelegramLanguage, sendTelegramTest } from "../actions";
import { TelegramTest } from "@/components/telegram-test";
import { testState } from "@/server/telegram/test-message";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).account.telegram.title };
}

/** Words between ** ** are shown in bold (the dictionary keeps the whole sentence, so each language can order it). */
function Bold({ text, strong = "font-semibold" }: { text: string; strong?: string }) {
  return (
    <>
      {text.split("**").map((part, i) => (i % 2 === 1 ? <span key={i} className={strong}>{part}</span> : part))}
    </>
  );
}

export default async function TelegramSettingsPage() {
  const [user, dict, locale] = await Promise.all([requireUser(), getDictionary(), getLocale()]);
  const t = dict.account.telegram;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const [botUsername, botToken, link, request, me] = await Promise.all([
    getSetting("telegram.botUsername"),
    getSecret("telegram.botToken"),
    prisma.telegramLink.findUnique({ where: { userId: user.id } }),
    prisma.telegramLinkRequest.findFirst({ where: { userId: user.id, expiresAt: { gt: new Date() } } }),
    prisma.user.findUnique({ where: { id: user.id }, select: { locale: true, telegramLanguage: true } }),
  ]);
  const ready = Boolean(botUsername && botToken);
  const test = link ? await testState({ userId: user.id }, link.linkedAt) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title={t.title} description={t.desc} back={{ href: "/settings", label: dict.account.back }} />
      {request && ready && (
        <Card className="border-warning-600/40">
          <CardHeader title={t.confirmTitle} icon={<MessageCircle />} />
          <CardBody className="space-y-3 text-sm">
            <p>
              <Bold text={request.username ? fmt(t.sharedUser, { user: `@${request.username}`, when: dt(request.createdAt) }) : fmt(t.shared, { when: dt(request.createdAt) })} />
            </p>
            <TelegramRequestForm />
            <LockForm action={cancelTelegramRequest}>
              <button type="submit" className="text-sm font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
                {t.notMe}
              </button>
            </LockForm>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title={t.linkTitle} icon={<MessageCircle />} action={link ? <Badge tone="success">{t.linked}</Badge> : <Badge>{t.notLinked}</Badge>} />
        <CardBody className="space-y-3 text-sm">
          {link ? (
            <>
              <p>
                <Bold text={link.username ? fmt(t.linkedTo, { user: `@${link.username}`, when: dt(link.linkedAt) }) : fmt(t.linkedPlain, { when: dt(link.linkedAt) })} />
              </p>
              {ready && test ? (
                <TelegramTest
                  action={sendTelegramTest}
                  title={t.testTitle}
                  tested={test.kind === "ok"}
                  badge={test.kind === "ok" ? t.testBadge : t.notTestedBadge}
                  line={test.kind === "ok" ? fmt(t.testOk, { when: dt(test.at) }) : test.kind === "waiting" ? fmt(t.testWaiting, { when: dt(test.sentAt) }) : t.testFirst}
                  button={t.sendTest}
                />
              ) : (
                <p className="text-muted">{t.botOff}</p>
              )}
              <LockForm action={unlinkTelegram}>
                <ConfirmSubmit message={t.confirmUnlink} variant="secondary">
                  {t.unlink}
                </ConfirmSubmit>
              </LockForm>
            </>
          ) : !ready ? (
            <p className="text-muted">{t.notSetUp}</p>
          ) : (
            <>
              <p className="text-muted">{t.intro}</p>
              <TelegramLinkForm />
              <p className="border-t border-line pt-3 text-muted">
                <Bold text={fmt(t.withoutCode, { bot: botUsername ?? "" })} strong="font-semibold text-ink" />
              </p>
            </>
          )}
        </CardBody>
      </Card>
      {me && (
        <Card>
          <CardBody>
            <TelegramLanguageForm action={saveTelegramLanguage} value={accountLang(me)} />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
