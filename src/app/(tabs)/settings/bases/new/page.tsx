import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/current-user";
import { may } from "@/lib/roles";
import { getBases } from "@/server/stays";
import { mayBeInCharge } from "@/server/people";
import { BaseForm } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function NewBasePage({ searchParams, user }: PageProps<"/settings/bases/new"> & { user: CurrentUser }) {
  const kind = (await searchParams).kind === "office" ? "office" : "home";
  const [t, bases, people] = await Promise.all([getDictionary(), getBases(), may(user.role, "accounts") ? mayBeInCharge() : undefined]);
  return (
    <>
      <PageHeader title={kind === "home" ? t.stay.addHome : t.stay.addOffice} leading={<BackLink href="/settings/bases" label={t.common.back} />} />
      <PageBody>
        <BaseForm key={kind} kind={kind} usual={!bases?.list.length} people={people} />
      </PageBody>
    </>
  );
});
