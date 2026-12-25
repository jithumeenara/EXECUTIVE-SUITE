import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { QuickForm } from "@/components/form";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { rupees } from "@/lib/fund-sums";
import { orderCategory } from "../../actions";
import { CategoryForm } from "./category-form";
import "@/app/fund-settings.css";

export default signedIn(async function CategoriesPage({ params }: PageProps<"/settings/funds/[id]/categories">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const fund = await prisma.fund.findUnique({
    where: { id },
    select: { name: true, categories: { orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, amount: true, period: true, periodFrom: true, periodTo: true } } },
  });
  if (!fund) notFound();
  const t = await getDictionary();
  const f = t.fundSet;
  const key = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
  const list = fund.categories;
  return (
    <>
      <PageHeader title={f.categories} small={fund.name} leading={<BackLink href={`/settings/funds/${id}`} label={t.common.back} />} />
      <PageBody>
        {list.length === 0 ? (
          <Empty>{f.noCategories}</Empty>
        ) : (
          <ListBox>
            {list.map((c, i) => {
              const period = c.period === "dates" ? `${dmy(key(c.periodFrom))} – ${dmy(key(c.periodTo))}` : c.period === "term" || c.period === "year" ? f.periods[c.period] : c.period;
              return (
                <div key={c.id} className="fs-row">
                  <ListRow href={`/settings/funds/${id}/categories/${c.id}`} title={c.name} note={c.amount === null ? f.categoryNoAmount : `${rupees(Number(c.amount))} · ${period}`} />
                  <div className="fs-move-box">
                    <QuickForm action={orderCategory} values={{ id: c.id, dir: "up", with: list[i - 1]?.id ?? "" }} className="fs-move" label={`${f.up}: ${c.name}`}>
                      <span aria-hidden="true">↑</span>
                    </QuickForm>
                    <QuickForm action={orderCategory} values={{ id: c.id, dir: "down", with: list[i + 1]?.id ?? "" }} className="fs-move" label={`${f.down}: ${c.name}`}>
                      <span aria-hidden="true">↓</span>
                    </QuickForm>
                  </div>
                </div>
              );
            })}
          </ListBox>
        )}
        <SectionTitle>{f.categoryNew}</SectionTitle>
        <CategoryForm key={list.length} fundId={id} />
      </PageBody>
    </>
  );
});
