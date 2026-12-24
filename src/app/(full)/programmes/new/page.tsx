import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { parseDateKey, todayKey } from "@/lib/time";
import { ProgrammeForm } from "../programme-form";

const BACK = /^\/(calendar(\/\d{4}-\d{2}-\d{2})?|programmes|)$/;

/** Add a programme, or an invitation (?invitation=1). A day can be given: ?date=YYYY-MM-DD. */
export default signedIn(async function NewProgramme({ searchParams }: PageProps<"/programmes/new">) {
  await io();
  const t = await getDictionary();
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const asked = one(q.date);
  const date = asked && parseDateKey(asked) ? asked : todayKey();
  const invitation = one(q.invitation) === "1";
  const b = one(q.back);
  const back = b && BACK.test(b) ? b : "/programmes";
  return (
    <>
      <PageHeader title={invitation ? t.prog.addInvitation : t.prog.add} leading={<BackLink href={back} label={t.prog.letterClose} close />} />
      <PageBody>
        <ProgrammeForm invitation={invitation} values={{ kind: "official", title: "", date, start: "10:00", end: "11:00", place: "", contactName: "", contactPhone: "", description: "", files: [] }} />
      </PageBody>
    </>
  );
});
