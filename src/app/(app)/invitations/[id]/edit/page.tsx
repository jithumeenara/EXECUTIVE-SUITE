import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toInputDate, toInputDateTime } from "@/lib/time";
import { listVisibleExecutives } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { InvitationForm } from "../../invitation-forms";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).invitations.editPage.title };
}

export default async function EditInvitationPage({ params }: PageProps<"/invitations/[id]/edit">) {
  const [user, { invitations }] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = invitations.editPage;
  const { id } = await params;
  const inv = await prisma.eventInvitation.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!inv || (visible && !visible.includes(inv.executiveId))) notFound();
  const [executives, venues] = await Promise.all([listVisibleExecutives(user), venueOptions()]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.title} back={{ href: `/invitations/${inv.id}`, label: t.back }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <InvitationForm
            cancelHref={`/invitations/${inv.id}`}
            executives={inv.programmeId ? executives.filter((e) => e.id === inv.executiveId).map((e) => ({ value: e.id, label: e.name })) : executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            values={{
              id: inv.id,
              version: inv.version,
              executiveId: inv.executiveId,
              receivedOn: toInputDate(inv.receivedOn),
              channel: inv.channel,
              reference: inv.reference ?? "",
              fromName: inv.fromName,
              organisation: inv.organisation ?? "",
              contactPhone: inv.contactPhone ?? "",
              eventTitle: inv.eventTitle,
              eventStart: toInputDateTime(inv.eventStart),
              eventEnd: toInputDateTime(inv.eventEnd),
              venueId: inv.venueId ?? "",
              place: inv.place ?? "",
              replyBy: toInputDate(inv.replyBy),
              notes: inv.notes ?? "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
