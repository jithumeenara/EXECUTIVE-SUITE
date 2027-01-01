import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import "@/app/system.css";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { formatBytes } from "@/lib/attachment-rules";
import { formatDateTime } from "@/lib/time";
import { FREE_A_DAY } from "@/lib/google-maps";
import { mapsUsage } from "@/server/google-maps";
import { backupState, workerStatus } from "@/server/worker-status";
import { MAKER_KEY, makerState } from "@/server/voice-lines";
import { BotForm, CheckBot, KeyForm, LimitForm, OnSwitch, VoiceKey } from "./forms";
import { VerifyKeys } from "./verify-keys";

// System configuration (PAGES.md /settings/system), the Google part: the server key (Places and
// Routes), Google on or off, the calls a day, and how many were used. Global Admin only: "not
// found" for every other login, and the actions refuse them too. The key never reaches the page.
export default signedIn(async function SystemPage() {
  await io();
  const t = await getDictionary();
  const w = t.system;
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: ["maps.apiKey", "maps.browserKey", "maps.enabled", "maps.dailyLimit", "telegram.botToken", "telegram.botName", MAKER_KEY] } }, select: { key: true, value: true, secret: true, updatedAt: true } });
  const row = (k: string) => rows.find((r) => r.key === k);
  const key = row("maps.apiKey");
  const set = !!key?.secret;
  const mapKey = row("maps.browserKey");
  const on = row("maps.enabled")?.value !== "off";
  const limit = row("maps.dailyLimit");
  const bot = row("telegram.botToken");
  const [usage, worker, backup, voice] = await Promise.all([mapsUsage(), workerStatus(new Date()), backupState(new Date()), makerState(new Date())]);
  const voiceRow = row(MAKER_KEY);
  const state = worker.telegram as keyof typeof w.worker | null;
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=admin" label={t.common.back} />} />
      <PageBody>
        <Note>{t.settings.gaNote}</Note>

        <SectionTitle icon="telegram">{w.bot}</SectionTitle>
        <BotForm name={bot?.secret ? (row("telegram.botName")?.value ?? "") : null} was={bot ? bot.updatedAt.toISOString() : "none"} />
        <p className="sys-state sys-after">
          {bot?.secret ? null : <small>{w.botNone}</small>}
          <small className={worker.running ? undefined : "sys-stop"}>{(state && w.worker[state]) || (worker.running ? w.worker.starting : w.worker.stopped)}</small>
        </p>
        {bot?.secret ? <CheckBot /> : null}

        <SectionTitle icon="shield">{w.backup}</SectionTitle>
        <p className="sys-state">
          <b>{backup.at ? fmt(w.backupLast, { when: formatDateTime(backup.at) }) : w.backupNone}</b>
          {backup.at ? <small>{fmt(w.backupSize, { size: formatBytes(backup.bytes) })}</small> : null}
          {backup.failedAt ? <small className="sys-stop">{fmt(w.backupFailed, { when: formatDateTime(backup.failedAt) })}</small> : backup.at && backup.bad ? <small className="sys-stop">{w.backupOld}</small> : null}
        </p>
        <Note>{w.backupNote}</Note>

        <SectionTitle icon="sound">{w.voice}</SectionTitle>
        <Note>{w.voiceNote}</Note>
        {voice.on ? (
          <p className="sys-state">
            <b>{voice.running ? w.voiceOn : voice.seenAt ? fmt(w.voiceSeen, { when: formatDateTime(voice.seenAt) }) : w.voiceNever}</b>
            <small>{fmt(w.voiceCount, { made: voice.made, waiting: voice.waiting })}</small>
          </p>
        ) : null}
        <VoiceKey set={voice.on} was={voiceRow ? voiceRow.updatedAt.toISOString() : "none"} />

        <SectionTitle icon="map">{w.google}</SectionTitle>
        <div className="list-box">
          <KeyForm which="server" when={set && key ? formatDateTime(key.updatedAt) : null} was={key ? key.updatedAt.toISOString() : "none"} />
          <KeyForm which="browser" when={mapKey?.secret ? formatDateTime(mapKey.updatedAt) : null} was={mapKey ? mapKey.updatedAt.toISOString() : "none"} />
        </div>
        {mapKey?.secret ? null : <Note>{w.mapKeyNone}</Note>}
        {set || mapKey?.secret ? <VerifyKeys map={!!mapKey?.secret} /> : null}
        <p className="sys-state sys-after">
          <small>{on ? w.googleOn : w.googleOff}</small>
        </p>
        <div>
          <OnSwitch on={on} />
        </div>

        <SectionTitle icon="shield">{w.limitTitle}</SectionTitle>
        <Note>{w.freeOnly}</Note>
        <LimitForm limit={limit?.value ?? ""} free={FREE_A_DAY.route} was={limit ? limit.updatedAt.toISOString() : "none"} />
        <ul className="sys-usage">
          {usage.map((u) => (
            <li key={u.call}>
              <b>{w.calls[u.call]}</b>
              <small>{fmt(w.usageLine, { today: u.today, limit: u.limit, month: u.month, stop: u.stop })}</small>
              {u.month >= u.stop ? <small className="sys-stop">{w.monthStopped}</small> : null}
            </li>
          ))}
        </ul>
      </PageBody>
    </>
  );
}, "system");
