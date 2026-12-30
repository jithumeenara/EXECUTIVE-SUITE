import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { AskForm } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { officerUses } from "@/server/work-setup";
import { deleteOfficer } from "../actions";
import { OfficerForm, OfficerSwitch } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function OfficerPage({ params }: PageProps<"/settings/officers/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const o = await prisma.officer.findUnique({ where: { id } });
  if (!o || o.removedAt) notFound();
  const used = (await officerUses(id)) > 0;
  const t = await getDictionary();
  const f = t.fundSet;
  return (
    <>
      <PageHeader title={o.name} leading={<BackLink href="/settings/officers" label={t.common.back} />} />
      <PageBody>
        {o.active ? null : <p className="tag tag-off" style={{ marginLeft: 0 }}>{f.off}</p>}
        <OfficerForm officer={{ id: o.id, version: o.version, name: o.name, designation: o.designation ?? "", office: o.office ?? "", phone: openField(o.phoneSealed, FIELD.officerPhone) ?? "" }} />
        <SectionTitle>{o.active ? f.switchOff : f.switchOn}</SectionTitle>
        <Note>{f.officerOffNote}</Note>
        <div className="mt-[12px] form-card">
          <OfficerSwitch id={o.id} active={o.active} />
        </div>
        <AskForm action={deleteOfficer} values={{ id: o.id, version: String(o.version) }} ask={t.ask.delete} about={`${o.name}: ${used ? f.officerDelUsed : f.officerDelNew}`} className="prog-delete press">
          <Icon name="remove" /> {f.officerDel}
        </AskForm>
      </PageBody>
    </>
  );
});
