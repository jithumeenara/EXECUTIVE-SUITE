import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import "@/app/system.css";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { timeOf } from "@/lib/quiet-hours";
import { istDateKey } from "@/lib/time";
import { StatusIcon } from "@/components/ui/status";
import { workerStatus } from "@/server/worker-status";
import { botName } from "@/server/telegram/settings";
import { isClearAfter } from "@/lib/chat-clear";
import { ClearForm, LinkForm, LinkedButtons, PushButton, QuietForm, RemoveBrowser } from "./parts";

// One's own Telegram chat, quiet hours and phone alerts. Everybody with a login; who receives which
// alert is the Global Admin's page (/settings/alerts).
export default signedIn(async function MyAlertsPage({ user }) {
  await io();
  const t = await getDictionary();
  const w = t.myAlerts;
  const [me, bot, worker] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { quietFrom: true, quietUntil: true, telegramLink: { select: { username: true, linkedAt: true, refusedAt: true, testOkAt: true, clearAfter: true } }, pushBrowsers: { select: { id: true, label: true, createdAt: true }, orderBy: { createdAt: "asc" } } } }),
    botName(),
    workerStatus(new Date()),
  ]);
  // Nobody reads the bot now: "Start" would get no answer.
  const quiet = !worker.running || ["badToken", "elsewhere", "retrying"].includes(worker.telegram ?? "");
  const link = me.telegramLink;
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=mine" label={t.common.back} />} />
      <PageBody>
        <SectionTitle icon="telegram">{w.telegram}</SectionTitle>
        {!bot ? (
          <Note>{w.notSetUp}</Note>
        ) : link ? (
          <>
            <p className={link.refusedAt ? "sys-state" : "sys-state tg-on"} role="status">
              <b>
                {link.refusedAt ? null : <StatusIcon status="done" />}
                {link.refusedAt ? w.refused : w.linked}
              </b>
              <small>
                {link.username ? `@${link.username} · ` : ""}
                {dmy(istDateKey(link.linkedAt))}
                {link.testOkAt ? ` · ${w.testOk}` : ""}
              </small>
            </p>
            {link.refusedAt || link.testOkAt ? null : <Note>{w.testNow}</Note>}
            {quiet ? <p className="sys-stop">{w.botAsleep}</p> : null}
            <LinkedButtons />
            <ClearForm key={link.clearAfter} after={isClearAfter(link.clearAfter) ? link.clearAfter : "never"} />
          </>
        ) : (
          <>
            {quiet ? <p className="sys-stop">{w.botAsleep}</p> : null}
            <LinkForm />
          </>
        )}

        <SectionTitle icon="moon">{w.quiet}</SectionTitle>
        <Note>{w.quietNote}</Note>
        <QuietForm from={timeOf(me.quietFrom)} until={timeOf(me.quietUntil)} />

        <SectionTitle icon="bell">{w.push}</SectionTitle>
        <Note>{w.pushNote}</Note>
        {me.pushBrowsers.length ? (
          <ul className="sys-usage">
            {me.pushBrowsers.map((b) => (
              <li key={b.id} className="tg-browser">
                <span>
                  <b>{b.label}</b>
                  <small>{fmt(w.since, { date: dmy(istDateKey(b.createdAt)) })}</small>
                </span>
                <RemoveBrowser id={b.id} label={b.label} />
              </li>
            ))}
          </ul>
        ) : null}
        <PushButton />
      </PageBody>
    </>
  );
});
