import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { termYears } from "@/lib/fund-sums";
import { getMember } from "@/server/member";
import { FundForm } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function NewFundPage() {
  const t = await getDictionary();
  const member = await getMember();
  return (
    <>
      <PageHeader title={t.fundSet.addFund} leading={<BackLink href="/settings/funds" label={t.common.back} />} />
      <PageBody>
        {member ? (
          <FundForm years={termYears(member.from, member.to)} term={{ from: member.from, to: member.to }} post={member.post} />
        ) : (
          <>
            <Note>{t.refusals.memberFirst}</Note>
            <Link href="/settings/member" className="btn-big btn-sec fs-add" style={{ border: 0 }}>
              {t.settings.memberRow}
            </Link>
          </>
        )}
      </PageBody>
    </>
  );
});
