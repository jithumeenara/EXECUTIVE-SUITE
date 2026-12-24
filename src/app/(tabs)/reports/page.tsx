import { signedIn } from "@/components/page-boundary";
import { Soon } from "@/components/soon";
import { getDictionary } from "@/i18n/server";

export default signedIn(async function ReportsPage() {
  const t = await getDictionary();
  return <Soon title={t.reports.title} back="/more" />;
});
