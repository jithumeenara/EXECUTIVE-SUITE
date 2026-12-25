import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { kindName, PRIVATE } from "@/lib/kinds";
import { kindRows } from "@/server/kinds";
import { KindForm, KindRemove } from "../forms";

export default signedIn(async function KindPage({ params }: PageProps<"/settings/kinds/[code]">) {
  const { code } = await params;
  const [t, rows] = await Promise.all([getDictionary(), kindRows()]);
  const kind = rows.find((r) => r.code === code && r.active && r.code !== PRIVATE);
  if (!kind) notFound();
  const name = kindName(t, code);
  return (
    <>
      <PageHeader title={name} leading={<BackLink href="/settings/kinds" label={t.common.back} />} />
      <PageBody>
        <KindForm kind={{ code, version: kind.version, name }} />
        <KindRemove code={code} />
      </PageBody>
    </>
  );
});
