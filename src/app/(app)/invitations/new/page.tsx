import type { Metadata } from "next";
import { ButtonLink, Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { InvitationForm } from "../invitation-forms";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).invitations.newPage.title };
}

export default async function NewInvitationPage({ searchParams }: PageProps<"/invitations/new">) {
  const [user, { invitations }] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = invitations.newPage;
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;
  const venues = await venueOptions();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.title} description={t.desc} back={{ href: "/invitations", label: t.back }} />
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
