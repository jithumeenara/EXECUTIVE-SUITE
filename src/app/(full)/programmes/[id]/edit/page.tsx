import { io } from "next/cache";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { isUuid } from "@/lib/ids";
import { linkValue } from "@/lib/maps-link";
import { isKind } from "@/lib/programme-rules";
import { toInputDateTime } from "@/lib/time";
import { ProgrammeForm } from "../../programme-form";

export default signedIn(async function EditProgramme({ params }: PageProps<"/programmes/[id]/edit">) {
  await io();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const t = await getDictionary();
  const p = await prisma.programme.findUnique({ where: { id }, include: { place: { select: { name: true, link: true, latitude: true, longitude: true } }, files: { select: { fileName: true }, orderBy: { createdAt: "asc" } } } });
  if (!p) notFound();
  const s = toInputDateTime(p.startsAt);
  return (
    <>
      <PageHeader title={t.prog.edit} leading={<BackLink href={`/programmes/${p.id}`} label={t.prog.letterClose} close />} />
      <PageBody>
        <ProgrammeForm
          values={{
            id: p.id,
            version: p.version,
            kind: isKind(p.kind) ? p.kind : "official",
            title: p.title,
            date: s.slice(0, 10),
            start: s.slice(11, 16),
            reach: p.reachAt ? toInputDateTime(p.reachAt).slice(11, 16) : "",
            place: p.place?.name ?? "",
            placeLink: linkValue(p.place),
            contactName: p.contactName ?? "",
            contactPhone: openField(p.contactPhoneSealed, FIELD.programmeContactPhone) ?? "",
            description: p.description ?? "",
            files: p.files.map((f) => f.fileName),
          }}
        />
      </PageBody>
    </>
  );
});
