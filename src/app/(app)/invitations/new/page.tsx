import type { Metadata } from "next";
import { ButtonLink, Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { InvitationForm } from "../invitation-forms";

export const metadata: Metadata = { title: "New invitation" };

export default async function NewInvitationPage({ searchParams }: PageProps<"/invitations/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />;
  const venues = await venueOptions();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New invitation" description="Register it when it arrives. Nothing goes on the schedule until it is accepted." back={{ href: "/invitations", label: "Invitations" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <InvitationForm
            cancelHref="/invitations"
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            values={{
              executiveId: executive.id,
              receivedOn: todayKey(),
              channel: "LETTER",
              reference: "",
              fromName: "",
              organisation: "",
              contactPhone: "",
              eventTitle: "",
              eventStart: "",
              eventEnd: "",
              venueId: "",
              place: "",
              replyBy: "",
              notes: "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
