import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { getBases } from "@/server/stays";
import { BasesForm } from "./bases-form";

// Settings → home and office: from where a day starts (DECISIONS 28).
export default signedIn(async function BasesPage() {
  const [t, bases] = await Promise.all([getDictionary(), getBases()]);
  return (
    <>
      <PageHeader title={t.stay.basesTitle} leading={<BackLink href="/settings" label={t.common.back} />} />
      <PageBody>
        {bases ? (
          <>
            <Note>{t.stay.basesNote}</Note>
            <BasesForm
              key={bases.version}
              home={bases.home?.name ?? ""}
              office={bases.office?.name ?? ""}
              homeFound={bases.home ? bases.home.latitude !== null : null}
              officeFound={bases.office ? bases.office.latitude !== null : null}
              usual={bases.usual}
              version={bases.version}
            />
          </>
        ) : (
          <>
            <Note>{t.refusals.memberFirst}</Note>
            <ListBox spaced className="mt-[14px]">
              <ListRow href="/settings/member" icon="profile" tone="blue" title={t.settings.memberRow} />
            </ListBox>
          </>
        )}
      </PageBody>
    </>
  );
});
