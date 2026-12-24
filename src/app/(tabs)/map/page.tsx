import { signedIn } from "@/components/page-boundary";
import { Soon } from "@/components/soon";
import { getDictionary } from "@/i18n/server";

export default signedIn(async function MapPage() {
  const t = await getDictionary();
  return <Soon title={t.map.title} back="/more" />;
});
