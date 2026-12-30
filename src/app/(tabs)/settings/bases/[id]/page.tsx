import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/current-user";
import { may } from "@/lib/roles";
import { getBases } from "@/server/stays";
import { prisma } from "@/lib/db";
import { mayBeInCharge } from "@/server/people";
import { BaseForm, BaseRemove } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function BasePage({ params, user }: PageProps<"/settings/bases/[id]"> & { user: CurrentUser }) {
  const { id } = await params;
  const [t, bases] = await Promise.all([getDictionary(), getBases()]);
  const b = bases?.list.find((x) => x.id === id);
  if (!b) notFound();
  const inCharge = (await prisma.memberBase.findUnique({ where: { id }, select: { inChargeId: true } }))?.inChargeId ?? "";
  const people = !may(user.role, "accounts") ? undefined : await mayBeInCharge(inCharge ? [inCharge] : []);
  return (
    <>
      <PageHeader title={b.label || t.stay.kinds[b.kind]} leading={<BackLink href="/settings/bases" label={t.common.back} />} />
      <PageBody>
        <BaseForm key={b.version} kind={b.kind} base={{ id: b.id, version: b.version, label: b.label, place: b.place.name, onMap: b.place.latitude !== null, inCharge }} people={people} usual={bases?.usual.base?.id === b.id} />
        <div className="mt-[12px] form-card">
          <BaseRemove id={b.id} version={b.version} />
        </div>
      </PageBody>
    </>
  );
});
