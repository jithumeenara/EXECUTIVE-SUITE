import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { getBases } from "@/server/stays";
import { BaseForm, BaseRemove } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function BasePage({ params }: PageProps<"/settings/bases/[id]">) {
  const { id } = await params;
  const [t, bases] = await Promise.all([getDictionary(), getBases()]);
  const b = bases?.list.find((x) => x.id === id);
  if (!b) notFound();
  return (
    <>
      <PageHeader title={b.label || t.stay.kinds[b.kind]} leading={<BackLink href="/settings/bases" label={t.common.back} />} />
      <PageBody>
        <BaseForm key={b.version} kind={b.kind} base={{ id: b.id, version: b.version, label: b.label, place: b.place.name, onMap: b.place.latitude !== null }} usual={bases?.usual.base?.id === b.id} />
        <div className="mt-[12px] form-card">
          <BaseRemove id={b.id} version={b.version} />
        </div>
      </PageBody>
    </>
  );
});
