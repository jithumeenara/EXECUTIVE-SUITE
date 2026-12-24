import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { ALERT_KEYS, AUDIENCES } from "@/lib/alerts";
import { allRecipients } from "@/server/alert-recipients";
import { RecipientSwitch } from "./switch";

// Who gets which alert (fund-19). Global Admin only: "not found" for every other login, and the
// action refuses them too (authorize("alerts")).
export default signedIn(async function AlertsPage() {
  const t = await getDictionary();
  const w = t.alertsPage;
  const all = await allRecipients();
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings" label={t.common.back} />} />
      <PageBody>
        <Note>{t.settings.gaNote}</Note>
        <div className="alert-box mt-[14px]">
          {ALERT_KEYS.map((key) => (
            <section key={key} className="alert-item" aria-label={w.names[key]}>
              <h3>{w.names[key]}</h3>
              <div className="pick-grid">
                {AUDIENCES.map((who) => (
                  <RecipientSwitch key={who} alert={key} who={who} on={all[key][who]} label={w.audiences[who]} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </PageBody>
    </>
  );
}, "alerts");
