import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { OfficerForm } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function NewOfficerPage() {
  const t = await getDictionary();
  return (
    <>
      <PageHeader title={t.fundSet.officerNew} leading={<BackLink href="/settings/officers" label={t.common.back} />} />
      <PageBody>
        <OfficerForm />
      </PageBody>
    </>
  );
});
