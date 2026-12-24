import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { PersonForm, SwitchButton } from "../forms";
import "@/app/people.css";

export default signedIn(async function PersonPage({ params }: PageProps<"/settings/people/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const p = await prisma.person.findUnique({ where: { id } });
  if (!p) notFound();
  const t = await getDictionary();
  const w = t.people;
  return (
    <>
      <PageHeader title={p.name} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>
        {p.active ? null : <p className="tag tag-off" style={{ marginLeft: 0 }}>{w.off}</p>}
        <PersonForm person={{ id: p.id, name: p.name, role: p.role, phone: openField(p.phoneSealed, FIELD.personPhone) ?? "", version: p.version }} />
        <SectionTitle>{p.active ? w.switchOff : w.switchOn}</SectionTitle>
        <Note>{w.offNote}</Note>
        <div className="mt-[12px] form-card">
          <SwitchButton kind="person" id={p.id} active={p.active} />
        </div>
      </PageBody>
    </>
  );
});
