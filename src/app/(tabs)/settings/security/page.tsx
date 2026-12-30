import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { auth } from "@/lib/auth";
import { sessionHeaders } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { formatDateTime, istDateKey } from "@/lib/time";
import { browserLabel } from "@/lib/web-push";
import { guessedSince } from "@/server/two-step-guard";
import { EndDevice, EndOthers, OwnMail } from "./parts";
import "@/app/system.css";

// Password, the devices signed in with this login, and two-step sign-in: every login.
export default signedIn(async function SecurityPage({ user }) {
  await io();
  const t = await getDictionary();
  const w = t.security;
  const ga = may(user.role, "accounts");
  const [here, sessions, me, guessed] = await Promise.all([
    auth.api.getSession({ headers: await sessionHeaders() }),
    prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, select: { id: true, userAgent: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoFactorEnabled: true } }),
    guessedSince(user.id),
  ]);
  const hereId = here?.session.id;
  const list = [...sessions].sort((a, b) => Number(b.id === hereId) - Number(a.id === hereId));
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=mine" label={t.common.back} />} />
      <PageBody>
        {guessed ? (
          <p className="form-answer is-error" role="alert">
            {fmt(w.guessed, { at: formatDateTime(guessed) })}
          </p>
        ) : null}
        <ListBox spaced>
          <ListRow href="/settings/password" icon="key" tone="yellow" title={t.settings.password} note={t.settings.passwordNote} />
          <ListRow href="/settings/security/two-step" icon="shield" tone="green" title={w.twoStep} note={me.twoFactorEnabled ? w.twoStepRowOn : w.twoStepRowOff} />
        </ListBox>

        {ga ? (
          <>
            <SectionTitle icon="key">{w.mailTitle}</SectionTitle>
            <Note>{w.mailNote}</Note>
            <OwnMail username={user.username} />
          </>
        ) : null}

        <SectionTitle icon="device">{w.devices}</SectionTitle>
        <Note>{w.devicesNote}</Note>
        <ul className="sys-usage" data-testid="devices">
          {list.map((s) => {
            const label = browserLabel(s.userAgent ?? "");
            return (
              <li key={s.id} className="tg-browser">
                <span>
                  <b>{label}</b>
                  <small>{s.id === hereId ? w.thisOne : fmt(w.since, { date: dmy(istDateKey(s.createdAt)) })}</small>
                </span>
                {s.id === hereId ? null : <EndDevice id={s.id} label={label} />}
              </li>
            );
          })}
        </ul>
        {list.length > 1 ? <EndOthers /> : null}
      </PageBody>
    </>
  );
});
