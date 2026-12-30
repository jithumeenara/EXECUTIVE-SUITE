import { io } from "next/cache";
import Link from "next/link";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { clockWords, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { parseDateKey, todayKey } from "@/lib/time";
import { isSitting, notSittings, PRIVATE, toChoose } from "@/lib/kinds";
import { houseOf } from "@/lib/term";
import { SittingAdd } from "@/components/sitting";
import { getMember } from "@/server/member";
import { kindRows } from "@/server/kinds";
import { visitedOn, visitTimes, visitWork } from "@/server/visits";
import { LinkSheet } from "../link/link-sheet";
import { ProgrammeForm } from "../programme-form";

const BACK = /^\/(calendar(\/\d{4}-\d{2}-\d{2}|\?m=\d{4}-\d{2}&d=\d{4}-\d{2}-\d{2})?|programmes|)$/;

/** Add a programme, or an invitation (?invitation=1). A day can be given: ?date=YYYY-MM-DD. */
export default signedIn(async function NewProgramme({ searchParams }: PageProps<"/programmes/new">) {
  await io();
  const [t, rows, member] = await Promise.all([getDictionary(), kindRows(), getMember()]);
  const kinds = notSittings(toChoose(rows));
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const asked = one(q.date);
  const date = asked && parseDateKey(asked) ? asked : todayKey();
  const invitation = one(q.invitation) === "1";
  const b = one(q.back);
  // From "work finished": the inauguration, with the work's name and place filled in.
  const workId = z.uuid().safeParse(one(q.work));
  const work = workId.success ? await prisma.work.findFirst({ where: { id: workId.data, removedAt: null }, select: { id: true, name: true, place: true } }) : null;
  // A stop at a work of ours on a day: the times that fit, and the form filled in with the chosen one.
  const visitId = z.uuid().safeParse(one(q.visit));
  const stop = visitId.success ? await visitWork(prisma, visitId.data) : null;
  const [times, visited] = stop ? await Promise.all([visitTimes(stop, date, new Date()), visitedOn(prisma, date)]) : [[], new Set<string>()];
  // The sittings of the member's own house have one picture above the form.
  const house = member && !stop && !work && !invitation ? houseOf(member.post) : null;
  const typed = one(q.start);
  const start = typed && /^([01]\d|2[0-3]):[0-5]\d$/.test(typed) ? typed : (times[0]?.at ?? "10:00");
  const spot = stop && stop.latitude !== null && stop.longitude !== null ? `${stop.latitude}, ${stop.longitude}` : "";
  const back = b && BACK.test(b) ? b : stop ? `/calendar/${date}` : work ? `/fund/work/${work.id}` : "/programmes";
  return (
    <>
      <PageHeader title={stop ? t.visit.title : invitation ? t.prog.addInvitation : t.prog.add} leading={<BackLink href={back} label={t.prog.letterClose} close />} trailing={stop || work ? null : <LinkSheet member={member?.name ?? null} kinds={kinds.filter((k) => k !== PRIVATE)} />} />
      <PageBody>
        {stop ? (
          <section className="visit-times" aria-label={t.visit.title}>
            <Note>{visited.has(stop.id) ? t.visit.already : times.length ? t.visit.lead : t.visit.noRoom}</Note>
            {times.map((s) => (
              <Link key={s.at} href={`/programmes/new?visit=${stop.id}&date=${date}&start=${s.at}`} replace className="list-row visit-time" aria-current={s.at === start ? "true" : undefined}>
                <b>{clockWords(s.at)}</b>
                <small>{fmt(s.after && s.before ? t.visit.between : s.after ? t.visit.after : t.visit.before, { after: s.after ?? "", before: s.before ?? "" })}</small>
              </Link>
            ))}
          </section>
        ) : null}
        {house ? <SittingAdd house={house} date={date} start={isSitting(one(q.kind) ?? "")} show /> : null}
        <ProgrammeForm key={stop ? start : "new"} kinds={kinds} invitation={invitation} workId={stop?.id} values={{ kind: kinds.includes("official") ? "official" : kinds[0], title: stop ? fmt(t.visit.name, { work: stop.name }).slice(0, 200) : work ? fmt(t.today.inauguration, { work: work.name }).slice(0, 200) : "", date, start, reach: "", place: stop ? (stop.place ?? stop.name) : (work?.place ?? ""), placeLink: spot, contactName: "", contactPhone: "", description: "", files: [] }} />
      </PageBody>
    </>
  );
});
