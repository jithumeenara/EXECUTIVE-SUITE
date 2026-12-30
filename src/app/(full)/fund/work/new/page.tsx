import { io } from "next/cache";
import Link from "next/link";
import type { Route } from "next";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { dmy } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import type { CurrentUser } from "@/lib/authz";
import { eyesOf } from "@/server/private";
import { todosForWork } from "@/server/programmes";
import { workFormData } from "../form-data";
import { WorkForm } from "../work-form";
import "@/app/fund.css";

// Add a work (fund-03). Opened from the fund page (?fund=) or a category page (?category=).
export default signedIn(async function NewWorkPage({ searchParams, user }: PageProps<"/fund/work/new"> & { user: CurrentUser }) {
  await io();
  const t = await getDictionary();
  const w = t.work;
  const sp = await searchParams;
  const member = await getMember();
  const today = todayKey();
  const back = (typeof sp.category === "string" && /^[0-9a-f-]{36}$/i.test(sp.category) ? `/fund/category/${sp.category}` : "/fund") as Route;
  const header = (to: Route) => <PageHeader title={w.newTitle} leading={<BackLink href={to} label={t.common.back} close />} />;
  let head = header(back);
  if (!member) {
    return (
      <>
        {head}
        <PageBody>
          <Note>
            <Link href="/setup">{t.refusals.memberFirst}</Link>
          </Note>
        </PageBody>
      </>
    );
  }
  if (today > member.to) {
    return (
      <>
        {head}
        <PageBody>
          <Note>{t.refusals.termOver}</Note>
        </PageBody>
      </>
    );
  }
  const [d, open] = await Promise.all([workFormData(member, today), eyesOf(user.id).then(todosForWork)]);
  // Opened from a promise: back to where it was made.
  const from = open.find((x) => x.id === sp.todo);
  if (from) head = header((from.programme ? `/programmes/${from.programme.id}` : "/todo") as Route);
  const todos = open.map((x) => ({ id: x.id, text: x.text, at: x.programme ? `${x.programme.title} · ${dmy(x.programme.date)}` : "" }));
  if (d.categories.length === 0) {
    return (
      <>
        {head}
        <PageBody>
          <Note>
            <Link href={"/settings/funds" as Route}>{w.noCategories}</Link>
          </Note>
        </PageBody>
      </>
    );
  }
  const wanted = typeof sp.category === "string" ? sp.category : "";
  const fund = typeof sp.fund === "string" ? sp.fund : "";
  const categoryId = d.categories.find((c) => c.id === wanted)?.id ?? d.categories.find((c) => c.fundId === fund)?.id ?? d.categories[0].id;
  return (
    <>
      {head}
      <PageBody>
        {d.stages.length === 0 ? (
          <Note>
            <Link href={"/settings/stages" as Route}>{w.noStages}</Link>
          </Note>
        ) : null}
        <WorkForm categories={d.categories} stages={d.stages} stageLists={d.stageLists} officers={d.officers} people={d.people} years={d.years} fy={d.fy} categoryId={categoryId} election={d.election} esakshi={d.esakshi} todos={todos} fromTodo={todos.find((x) => x.id === sp.todo)} />
      </PageBody>
    </>
  );
});
