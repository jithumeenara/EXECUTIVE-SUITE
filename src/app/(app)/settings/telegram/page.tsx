import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { getSecret, getSetting } from "@/server/system-settings";
import { cancelTelegramRequest, unlinkTelegram } from "../actions";
import { TelegramLinkForm, TelegramRequestForm, TelegramTestForm } from "../telegram-form";

export const metadata: Metadata = { title: "Telegram" };

export default async function TelegramSettingsPage() {
  const user = await requireUser();
  const [botUsername, botToken, link, request] = await Promise.all([
    getSetting("telegram.botUsername"),
    getSecret("telegram.botToken"),
    prisma.telegramLink.findUnique({ where: { userId: user.id } }),
    prisma.telegramLinkRequest.findFirst({ where: { userId: user.id, expiresAt: { gt: new Date() } } }),
  ]);
  const ready = Boolean(botUsername && botToken);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Telegram" description="Your schedule and alerts in Telegram" back={{ href: "/settings", label: "Settings" }} />
      {request && ready && (
        <Card className="border-warning-600/40">
          <CardHeader title="Confirm Telegram link" icon={<MessageCircle />} />
          <CardBody className="space-y-3 text-sm">
            <p>
              A Telegram chat{request.username ? <> (<span className="font-semibold">@{request.username}</span>)</> : null} shared your phone number with the bot at {formatDateTime(request.createdAt)}. If it was you, confirm with your password. If not, tap
              &ldquo;Not me&rdquo; and tell your administrator.
            </p>
            <TelegramRequestForm />
            <LockForm action={cancelTelegramRequest}>
              <button type="submit" className="text-sm font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
                Not me
              </button>
            </LockForm>
          </CardBody>
        </Card>
      )}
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
              <LockForm action={unlinkTelegram}>
                <ConfirmSubmit message="Unlink Telegram? The bot stops sending you messages." variant="secondary">
                  Unlink Telegram
                </ConfirmSubmit>
              </LockForm>
            </>
          ) : !ready ? (
            <p className="text-muted">Telegram is not set up yet. The Global Administrator adds the bot in System configuration.</p>
          ) : (
            <>
              <p className="text-muted">Link once, then ask the bot for any day&apos;s schedule and get your alerts there. Only you can use your link.</p>
              <TelegramLinkForm />
              <p className="border-t border-line pt-3 text-muted">
                Or, without a code: open <span className="font-semibold text-ink">@{botUsername}</span> in Telegram, tap <span className="font-semibold text-ink">Start</span> and then{" "}
                <span className="font-semibold text-ink">Share my phone number</span>, then come back here and confirm with your password. This works when the phone number in your profile is the number on your Telegram.
              </p>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
