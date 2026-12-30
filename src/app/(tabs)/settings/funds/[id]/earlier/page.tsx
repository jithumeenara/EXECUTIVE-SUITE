import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { fyOf, periodLabel, samePeriod, spanOf } from "@/lib/fund-sums";
import { todayKey } from "@/lib/time";
import { plainNz } from "../../money";
import { EarlierForm } from "./earlier-form";
import "@/app/fund-settings.css";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const n = (v: bigint | null | undefined) => plainNz(v === null || v === undefined ? null : Number(v));

export default signedIn(async function EarlierPage({ params }: PageProps<"/settings/funds/[id]/earlier">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const fund = await prisma.fund.findUnique({
    where: { id, removedAt: null },
    select: {
      name: true,
      span: true,
      spanFrom: true,
      earlier: true,
      categories: { orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, period: true, periodFrom: true, periodTo: true, earlier: true } },
    },
  });
  if (!fund) notFound();
  const t = await getDictionary();
  const e = fund.earlier;
  // The "this year" figures belong to the period of the fund they were saved in; in a new one they no longer count.
  const now = fyOf(todayKey());
  const span = spanOf(fund.span, fund.spanFrom);
  const here = typeof e?.fy === "number" && samePeriod(span, e.fy, now);
  const mode = e?.mode === "total" || e?.mode === "byCategory" ? e.mode : "none";
  return (
    <>
      <PageHeader title={t.fundSet.earlierTitle} small={fund.name} leading={<BackLink href={`/settings/funds/${id}`} label={t.common.back} />} />
      <PageBody>
        <EarlierForm
          data={{
            fundId: id,
            version: e?.version ?? 0,
            span: fund.span,
            mode,
            fy: periodLabel(span, now),
            totalAll: n(e?.totalAll),
            totalThisYear: here ? n(e?.totalThisYear) : "",
            unknownAll: n(e?.unknownAll),
            unknownThisYear: here ? n(e?.unknownThisYear) : "",
            categories: fund.categories.map((c) => ({
              id: c.id,
              name: c.name,
              period: c.period,
              from: day(c.periodFrom),
              to: day(c.periodTo),
              all: n(c.earlier?.all),
              year: here ? n(c.earlier?.thisYear) : "",
              within: n(c.earlier?.withinDates),
            })),
          }}
        />
      </PageBody>
    </>
  );
});
