import { signedIn } from "@/components/page-boundary";
import "@/app/system.css";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { FREE_A_DAY } from "@/lib/google-maps";
import { mapsUsage } from "@/server/google-maps";
import { KeyForm, LimitForm, OnSwitch } from "./forms";

// System configuration (PAGES.md /settings/system), the Google part: the server key (Places and
// Routes), Google on or off, the calls a day, and how many were used. Global Admin only: "not
// found" for every other login, and the actions refuse them too. The key never reaches the page.
export default signedIn(async function SystemPage() {
  const t = await getDictionary();
  const w = t.system;
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: ["maps.apiKey", "maps.enabled", "maps.dailyLimit"] } }, select: { key: true, value: true, secret: true, updatedAt: true } });
  const row = (k: string) => rows.find((r) => r.key === k);
  const key = row("maps.apiKey");
  const set = !!key?.secret;
  const on = row("maps.enabled")?.value !== "off";
  const limit = row("maps.dailyLimit");
  const usage = await mapsUsage();
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings" label={t.common.back} />} />
      <PageBody>
        <Note>{t.settings.gaNote}</Note>

        <SectionTitle>{w.google}</SectionTitle>
        <p className="sys-state">
          <b>{set ? w.keySet : w.keyNone}</b>
          <small>{on ? w.googleOn : w.googleOff}</small>
        </p>
        <KeyForm set={set} was={key ? key.updatedAt.toISOString() : "none"} />
        <div className="mt-[12px]">
          <OnSwitch on={on} />
        </div>

        <SectionTitle>{w.limitTitle}</SectionTitle>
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
