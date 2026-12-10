import type { Metadata } from "next";
import { Alert, Card, CardBody, EmptyState, ButtonLink, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { addMinutes, parseDateKey, toInputDateTime } from "@/lib/time";
import { prisma } from "@/lib/db";
import { inviter } from "@/lib/invitations";
import { resolveExecutive } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { ProgrammeForm } from "../programme-form";

export const metadata: Metadata = { title: "New programme" };

export default async function NewProgrammePage({ searchParams }: PageProps<"/programmes/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  // "Add to schedule" from an accepted invitation: the form starts with its details.
  const invitationId = typeof sp.invitation === "string" && /^[0-9a-f-]{36}$/i.test(sp.invitation) ? sp.invitation : null;
  const inv = invitationId ? await prisma.eventInvitation.findUnique({ where: { id: invitationId } }) : null;
  const visible = inv ? await visibleExecutiveIds(user) : null;
  const fromInvitation = inv && inv.status === "ACCEPTED" && !inv.programmeId && (!visible || visible.includes(inv.executiveId)) ? inv : null;
  const { executive, executives } = await resolveExecutive(user, fromInvitation?.executiveId ?? sp.exec);
  if (!executive) {
    return <EmptyState title="Add the executive's profile first" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />;
  }
  const venues = await venueOptions();
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : "";
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="New programme"
        description="Enter the official times given by the organisers."
        back={fromInvitation ? { href: `/invitations/${fromInvitation.id}`, label: "Invitation" } : { href: "/programmes", label: "Programmes" }}
      />
      {invitationId && !fromInvitation && (
        <div className="mb-4">
          <Alert tone="warning">That invitation is not accepted, is already on the schedule or cannot be found. This is an empty form.</Alert>
        </div>
      )}
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ProgrammeForm
            invitationId={fromInvitation?.id}
            cancelHref={fromInvitation ? `/invitations/${fromInvitation.id}` : "/programmes"}
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            values={
              fromInvitation
                ? {
                    executiveId: fromInvitation.executiveId,
                    title: fromInvitation.eventTitle,
                    venueId: fromInvitation.venueId ?? "",
                    officialStart: toInputDateTime(fromInvitation.eventStart),
                    officialEnd: toInputDateTime(fromInvitation.eventEnd ?? (fromInvitation.eventStart ? addMinutes(fromInvitation.eventStart, 60) : null)),
                    status: "PLANNED",
                    organiserName: inviter(fromInvitation).slice(0, 120),
                    organiserPhone: fromInvitation.contactPhone ?? "",
                    description: [fromInvitation.place && !fromInvitation.venueId ? `Place: ${fromInvitation.place}` : null, fromInvitation.reference ? `Invitation ref. ${fromInvitation.reference}` : null].filter(Boolean).join("\n"),
                    notes: fromInvitation.notes ?? "",
                  }
                : {
                    executiveId: executive.id,
                    title: "",
                    venueId: typeof sp.venue === "string" ? sp.venue : "",
                    officialStart: date ? `${date}T10:00` : "",
                    officialEnd: date ? `${date}T11:00` : "",
                    status: "PLANNED",
                    organiserName: "",
                    organiserPhone: "",
                    description: "",
                    notes: "",
                  }
            }
          />
        </CardBody>
      </Card>
    </div>
  );
}
