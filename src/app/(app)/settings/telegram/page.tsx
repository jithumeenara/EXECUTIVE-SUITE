import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { getSecret, getSetting } from "@/server/system-settings";
import { unlinkTelegram } from "../actions";
import { TelegramLinkForm, TelegramTestForm } from "../telegram-form";

export const metadata: Metadata = { title: "Telegram" };

export default async function TelegramSettingsPage() {
  const user = await requireUser();
  const [botUsername, botToken, link] = await Promise.all([getSetting("telegram.botUsername"), getSecret("telegram.botToken"), prisma.telegramLink.findUnique({ where: { userId: user.id } })]);
  const ready = Boolean(botUsername && botToken);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Telegram" description="Your schedule and alerts in Telegram" back={{ href: "/settings", label: "Settings" }} />
      <Card>
        <CardHeader title="Telegram link" icon={<MessageCircle />} action={link ? <Badge tone="success">Linked</Badge> : <Badge>Not linked</Badge>} />
        <CardBody className="space-y-3 text-sm">
          {link ? (
            <>
              <p>
                Linked{link.username ? <> to <span className="font-semibold">@{link.username}</span></> : null} since {formatDateTime(link.linkedAt)}. In the chat with the bot, type{" "}
                <span className="font-semibold">schedule</span>, <span className="font-semibold">today</span> or <span className="font-semibold">tomorrow</span>. Alerts from the bell are forwarded there
                (title and a link only).
              </p>
              {ready ? <TelegramTestForm /> : <p className="text-muted">The bot is switched off in System configuration, so nothing is sent at the moment.</p>}
              <form action={unlinkTelegram}>
                <ConfirmSubmit message="Unlink Telegram? The bot stops sending you messages." variant="secondary">
                  Unlink Telegram
                </ConfirmSubmit>
              </form>
            </>
          ) : !ready ? (
            <p className="text-muted">Telegram is not set up yet. The Global Administrator adds the bot in System configuration.</p>
          ) : (
            <>
              <p className="text-muted">Link once, then ask the bot for any day&apos;s schedule and get your alerts there. Only you can use your link.</p>
              <TelegramLinkForm />
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
