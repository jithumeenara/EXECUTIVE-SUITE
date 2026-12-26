import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { getBases } from "@/server/stays";
import { mayBeInCharge } from "@/server/people";
import { BaseForm } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function NewBasePage({ searchParams }: PageProps<"/settings/bases/new">) {
  const kind = (await searchParams).kind === "office" ? "office" : "home";
  const [t, bases, people] = await Promise.all([getDictionary(), getBases(), mayBeInCharge()]);
  return (
    <>
      <PageHeader title={kind === "home" ? t.stay.addHome : t.stay.addOffice} leading={<BackLink href="/settings/bases" label={t.common.back} />} />
      <PageBody>
        <BaseForm key={kind} kind={kind} usual={!bases?.list.length} people={people} />
      </PageBody>
    </>
  );
});
