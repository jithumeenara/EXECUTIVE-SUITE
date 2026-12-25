import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { KindForm } from "../forms";

export default signedIn(async function NewKindPage() {
  const t = await getDictionary();
  return (
    <>
      <PageHeader title={t.kindSet.add} leading={<BackLink href="/settings/kinds" label={t.common.back} />} />
      <PageBody>
        <KindForm />
      </PageBody>
    </>
  );
});
