import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { mascotLogins } from "@/server/mascot";
import { MascotLoginsForm } from "./form";
import "@/app/fund-settings.css";

// Which logins have the mascot on the dashboard (owner, 30 Dec 2026). Global Admin only: "not found"
// for every other login, and the action refuses them too.
export default signedIn(async function MascotPage() {
  const t = await getDictionary();
  const logins = await mascotLogins();
  return (
    <>
      <PageHeader title={t.mascot.who} leading={<BackLink href="/settings?tab=admin" label={t.common.back} />} />
      <PageBody>
        <Note>{t.mascot.whoNote}</Note>
        <MascotLoginsForm logins={logins} />
      </PageBody>
    </>
  );
}, "accounts");
