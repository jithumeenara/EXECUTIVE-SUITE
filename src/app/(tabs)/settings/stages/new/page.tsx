import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { StageForm } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function NewStagePage() {
  const t = await getDictionary();
  return (
    <>
      <PageHeader title={t.fundSet.stageNew} leading={<BackLink href="/settings/stages" label={t.common.back} />} />
      <PageBody>
        <StageForm />
      </PageBody>
    </>
  );
});
