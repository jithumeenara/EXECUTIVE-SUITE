import { notFound } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { rupees, spanOf, termYears } from "@/lib/fund-sums";
import { fundUses } from "@/server/fund-settings";
import { getMember } from "@/server/member";
import { AskForm } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { deleteFund } from "../actions";
import { FundForm, FundSwitch } from "../forms";
import { plain } from "../money";
import { earlierTotal } from "../summary";
import "@/app/fund-settings.css";

export default signedIn(async function FundPage({ params }: PageProps<"/settings/funds/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const fund = await prisma.fund.findUnique({
    where: { id },
    include: { years: true, earlier: true, categories: { select: { earlier: { select: { all: true } } } } },
  });
  if (!fund || fund.removedAt) notFound();
  const t = await getDictionary();
  const f = t.fundSet;
  const member = await getMember();
  const uses = await fundUses(id);
  const earlier = earlierTotal(fund.earlier, fund.categories);
  const mode = fund.earlier?.mode;
  const earlierNote = !fund.earlier || mode === "none" || (mode !== "total" && mode !== "byCategory") ? f.earlierNone : `${f.modes[mode]} · ${rupees(earlier)}`;
  const years: Record<number, string> = {};
  for (const y of fund.years) years[y.fy] = plain(Number(y.amount));
  return (
    <>
      <PageHeader title={fund.name} leading={<BackLink href="/settings/funds" label={t.common.back} />} />
      <PageBody>
        {fund.active ? null : <p className="tag tag-off" style={{ marginLeft: 0 }}>{f.off}</p>}
        {member ? (
          <FundForm
            fund={{
              id: fund.id,
              version: fund.version,
              name: fund.name,
              span: spanOf(fund.span, fund.spanFrom),
              years,
              termLimit: plain(fund.termLimit === null ? null : Number(fund.termLimit)),
              carryForward: fund.carryForward,
              overTakesNext: fund.overTakesNext,
              opening: plain(fund.openingAmount === null ? null : Number(fund.openingAmount)),
              note: fund.note ?? "",
            }}
            years={termYears(member.from, member.to)}
            term={{ from: member.from, to: member.to }}
            post={member.post}
          />
        ) : (
          <>
            <Note>{t.refusals.memberFirst}</Note>
            <Link href="/settings/member" className="btn-big btn-sec fs-add" style={{ border: 0 }}>
              {t.member.add}
            </Link>
          </>
        )}

        <SectionTitle>{f.work}</SectionTitle>
        <ListBox spaced>
          <ListRow href={`/settings/funds/${id}/earlier`} icon="history" tone="violet" title={f.earlierRow} note={earlierNote} />
          <ListRow href={`/settings/funds/${id}/categories`} icon="category" tone="yellow" title={f.categoriesRow} note={fmt(f.count, { n: fund.categories.length })} />
        </ListBox>

        <SectionTitle>{fund.active ? f.switchOff : f.switchOn}</SectionTitle>
        <Note>{f.offNote}</Note>
        <div className="mt-[12px] form-card">
          <FundSwitch id={fund.id} active={fund.active} />
        </div>
        <AskForm action={deleteFund} values={{ id: fund.id, version: String(fund.version) }} ask={t.ask.delete} about={`${fund.name}: ${uses.works > 0 || uses.money ? fmt(f.fundDelUsed, { n: uses.works }) : f.fundDelNew}`} className="prog-delete press">
          <Icon name="remove" /> {f.fundDel}
        </AskForm>
      </PageBody>
    </>
  );
});
