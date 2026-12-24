import { signedIn } from "@/components/page-boundary";
import { Soon } from "@/components/soon";
import { getDictionary } from "@/i18n/server";

export default signedIn(async function ProfilePage() {
  const t = await getDictionary();
  return <Soon title={t.more.profile} back="/more" />;
});
