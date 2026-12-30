import { notTheMember } from "@/server/member-people";
import { signedIn } from "@/components/page-boundary";
import { ALERT_ICONS } from "@/components/ui/icon-map";
import { IconTile } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { ALERT_KEYS, audiencesOf } from "@/lib/alerts";
import { allRecipients } from "@/server/alert-recipients";
import { prisma } from "@/lib/db";
import { LIMIT_KEYS, usualLimit } from "@/server/alerts";
import { getMember } from "@/server/member";
import { unreached } from "@/server/telegram/settings";
import { sheetTime } from "@/server/day-sheet";
import { withTitle } from "@/lib/member-title";
import { LimitsForm } from "./limits";
import { SheetForm } from "./sheet-form";
import { RecipientSwitch } from "./switch";

// Who gets which alert (fund-19). Global Admin only: "not found" for every other login, and the
// action refuses them too (authorize("alerts")).
export default signedIn(async function AlertsPage() {
  const t = withTitle(await getDictionary(), await getMember());
  const w = t.alertsPage;
  const [all, missing, member, saved] = await Promise.all([allRecipients(), unreached(), getMember(), prisma.systemSetting.findMany({ where: { key: { in: LIMIT_KEYS.map((k) => `alerts.${k}`) } }, select: { key: true, value: true } })]);
  // A login that is the member's or a PA's is chosen by the two switches; everybody else one by one.
  const [time, others] = await Promise.all([
    sheetTime(),
    prisma.person.findMany({ where: { AND: [await notTheMember(prisma), { active: true, OR: [{ userId: null }, { user: { alertLabel: "none", active: true } }] }] }, orderBy: { name: "asc" }, select: { id: true, name: true, daySheet: true } }),
  ]);
  const limits = LIMIT_KEYS.map((key) => ({ key, value: saved.find((s) => s.key === `alerts.${key}`)?.value ?? "", usual: usualLimit(key, member?.post ?? "MLA") }));
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=admin" label={t.common.back} />} />
      <PageBody>
        <Note>{t.settings.gaNote}</Note>
        <div className="alert-box mt-[14px]">
          {ALERT_KEYS.map((key) => (
            <section key={key} className="alert-item" aria-label={w.names[key]}>
              <h3>
                <IconTile name={ALERT_ICONS[key]} tone="grey" />
                {w.names[key]}
              </h3>
              <div className="pick-grid">
                {audiencesOf(key).map((who) => (
                  <RecipientSwitch key={who} alert={key} who={who} on={all[key][who]} label={w.audiences[who]} />
                ))}
              </div>
            </section>
          ))}
        </div>

        <SectionTitle icon="calendar">{w.sheetTitle}</SectionTitle>
        <Note>{w.sheetNote}</Note>
        <SheetForm key={`${time} ${others.map((p) => (p.daySheet ? p.id : "")).join()}`} time={time} people={others} />

        {missing.length ? (
          <>
            <SectionTitle>{w.unreached}</SectionTitle>
            <ListBox small spaced>
              {missing.map((m) => (
                <ListRow key={m.key} href={m.login ? `/settings/logins/${m.key}` : `/settings/people/${m.key}`} icon="profile" tone="violet" title={m.name} note={w[m.why]} />
              ))}
            </ListBox>
          </>
        ) : null}

        <SectionTitle>{w.limits}</SectionTitle>
        <Note>{w.limitsNote}</Note>
        <LimitsForm limits={limits} />
      </PageBody>
    </>
  );
}, "alerts");
