import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toInputDateTime } from "@/lib/time";
import { listVisibleExecutives } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { getDictionary } from "@/i18n/server";
import { ProgrammeForm } from "../../programme-form";
import { isProtected } from "@/lib/change-requests";
import { isScheduleApprover } from "@/server/change-requests";
import { contactsFor } from "@/server/programme-contacts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).programmeForm.editTitle };
}

export default async function EditProgrammePage({ params }: PageProps<"/programmes/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const t = (await getDictionary()).programmeForm;
  const p = await prisma.programme.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!p || (visible && !visible.includes(p.executiveId))) notFound();
  const [executives, venues] = await Promise.all([listVisibleExecutives(user, { includeInactive: true }), venueOptions()]);
  const contacts = (await contactsFor([p.id])).get(p.id) ?? [];
  const approvalNeeded = isProtected(p.status) && !(await isScheduleApprover(user, p.executiveId));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.editTitle} description={t.editDesc} back={{ href: `/programmes/${p.id}`, label: p.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ProgrammeForm
            cancelHref={`/programmes/${p.id}`}
            approvalNeeded={approvalNeeded}
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            values={{
              id: p.id,
              version: p.version,
              executiveId: p.executiveId,
              title: p.title,
              venueId: p.venueId ?? "",
              officialStart: toInputDateTime(p.officialStart),
              officialEnd: toInputDateTime(p.officialEnd),
              status: p.status,
              contacts: contacts.map((c) => ({ name: c.name, role: c.role ?? "", phone: c.phone ?? "", ...(c.phoneUnreadable ? { keepId: c.id } : {}) })),
              description: p.description ?? "",
              notes: p.notes ?? "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
