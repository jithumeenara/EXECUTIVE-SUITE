import { io } from "next/cache";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { parseDateKey, todayKey } from "@/lib/time";
import { toChoose } from "@/lib/kinds";
import { kindRows } from "@/server/kinds";
import { ProgrammeForm } from "../programme-form";

const BACK = /^\/(calendar(\/\d{4}-\d{2}-\d{2}|\?m=\d{4}-\d{2}&d=\d{4}-\d{2}-\d{2})?|programmes|)$/;

/** Add a programme, or an invitation (?invitation=1). A day can be given: ?date=YYYY-MM-DD. */
export default signedIn(async function NewProgramme({ searchParams }: PageProps<"/programmes/new">) {
  await io();
  const [t, rows] = await Promise.all([getDictionary(), kindRows()]);
  const kinds = toChoose(rows);
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const asked = one(q.date);
  const date = asked && parseDateKey(asked) ? asked : todayKey();
  const invitation = one(q.invitation) === "1";
  const b = one(q.back);
  // From "work finished": the inauguration, with the work's name and place filled in.
  const workId = z.uuid().safeParse(one(q.work));
  const work = workId.success ? await prisma.work.findFirst({ where: { id: workId.data, removedAt: null }, select: { id: true, name: true, place: true } }) : null;
  const back = b && BACK.test(b) ? b : work ? `/fund/work/${work.id}` : "/programmes";
  return (
    <>
      <PageHeader title={invitation ? t.prog.addInvitation : t.prog.add} leading={<BackLink href={back} label={t.prog.letterClose} close />} />
      <PageBody>
        <ProgrammeForm kinds={kinds} invitation={invitation} values={{ kind: kinds.includes("official") ? "official" : kinds[0], title: work ? fmt(t.today.inauguration, { work: work.name }).slice(0, 200) : "", date, start: "10:00", reach: "", place: work?.place ?? "", contactName: "", contactPhone: "", description: "", files: [] }} />
      </PageBody>
    </>
  );
});
