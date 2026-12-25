import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { OwnPasswordForm } from "./form";

export default signedIn(async function PasswordPage() {
  const t = await getDictionary();
  return (
    <>
      <PageHeader title={t.password.title} leading={<BackLink href="/settings/security" label={t.common.back} />} />
      <PageBody>
        <OwnPasswordForm />
      </PageBody>
    </>
  );
});
