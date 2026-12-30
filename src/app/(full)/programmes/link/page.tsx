import { randomUUID } from "node:crypto";
import { io } from "next/cache";
import Link from "next/link";
import { AskForm } from "@/components/form";
import { signedIn } from "@/components/page-boundary";
import { Arrow } from "@/components/ui/icons";
import { BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { toInputDateTime } from "@/lib/time";
import { getMember } from "@/server/member";
import type { CurrentUser } from "@/lib/authz";
import { nameFor } from "@/server/hidden-admin";
import { eyesOf } from "@/server/private";
import { kindName, notSittings, PRIVATE, toChoose } from "@/lib/kinds";
import { kindRows } from "@/server/kinds";
import { recentLinks, type LinkRow } from "@/server/organiser-links";
import { endOrganiserLink } from "./actions";
import { LinkForm } from "./link-form";

/** A link for an organiser: they fill in the programme themselves, and it comes as an invitation. */
export default signedIn(async function OrganiserLinks({ user }: { user: CurrentUser }) {
  const shown = await nameFor(user);
  await io();
  const [t, links, member, kinds] = await Promise.all([getDictionary(), eyesOf(user.id).then((eyes) => recentLinks(new Date(), eyes)), getMember(), kindRows()]);
  const w = t.organiser;
  const at = (d: Date) => {
    const [day, time] = toInputDateTime(d).split("T");
    return `${dmy(day).slice(0, 5)} ${clockWords(time)}`;
  };
  const says = (l: LinkRow) => (l.state === "open" ? fmt(w.openUntil, { time: at(l.expiresAt) }) : l.state === "used" && l.usedAt ? fmt(w.cameAt, { time: at(l.usedAt) }) : w.over);
  return (
    <>
      <PageHeader title={w.pageTitle} leading={<BackLink href="/programmes?f=invitations" label={t.common.back} />} />
      <PageBody>
        <p className="note">{w.pageLead}</p>
        <LinkForm id={randomUUID()} member={member?.name ?? null} kinds={notSittings(toChoose(kinds)).filter((k) => k !== PRIVATE)} />
        {links.length ? (
          <>
            <SectionTitle>{w.recent}</SectionTitle>
            <div className="list-box link-list">
              {links.map((l) =>
                l.programme ? (
                  <Link key={l.id} href={`/programmes/${l.programme.id}`} className="list-row">
                    <span>
                      {l.programme.title}
                      <small>{[kindName(t, l.kind), l.forWhom, says(l)].filter(Boolean).join(" · ")}</small>
                    </span>
                    <Arrow />
                  </Link>
                ) : (
                  <div key={l.id} className="list-row">
                    <span>
                      {l.forWhom ?? w.noName}
                      <small>{[kindName(t, l.kind), says(l), shown(l.byId, l.by)].filter(Boolean).join(" · ")}</small>
                    </span>
                    {l.state === "open" ? (
                      <AskForm action={endOrganiserLink} ask={t.ask.end} about={l.forWhom ?? w.noName} values={{ id: l.id }} className="link-end press">
                        {w.end}
                      </AskForm>
                    ) : null}
                  </div>
                ),
              )}
            </div>
          </>
        ) : null}
      </PageBody>
    </>
  );
});
