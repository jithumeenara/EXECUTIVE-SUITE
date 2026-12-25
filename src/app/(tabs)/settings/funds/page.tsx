import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { fyOf, rupees } from "@/lib/fund-sums";
import { todayKey } from "@/lib/time";
import { fundList } from "./summary";
import "@/app/fund-settings.css";

// All funds (switched-off ones last). Never deleted, only switched off.
export default signedIn(async function FundsPage() {
  const t = await getDictionary();
  const f = t.fundSet;
  const funds = await fundList(fyOf(todayKey()));
  return (
    <>
      <PageHeader title={f.funds} leading={<BackLink href="/settings?tab=funds" label={t.common.back} />} />
      <PageBody>
        {funds.length === 0 ? (
          <Empty>{f.noFunds}</Empty>
        ) : (
          <ListBox spaced>
            {funds.map((x) => (
              <ListRow
                key={x.id}
                href={`/settings/funds/${x.id}`} icon="fund" tone="green"
                title={
                  <>
                    {x.name}
                    {x.active ? null : <span className="tag tag-off">{f.off}</span>}
                  </>
                }
                note={x.amount === null ? f.fundsNoteNone : fmt(f.fundsNote, { period: x.period || f.wholeTerm, amount: rupees(x.amount), earlier: rupees(x.earlier) })}
              />
            ))}
          </ListBox>
        )}
        <Link href="/settings/funds/new" className="fs-add">
          <Icon name="add" /> {f.addFund}
        </Link>
      </PageBody>
    </>
  );
});
