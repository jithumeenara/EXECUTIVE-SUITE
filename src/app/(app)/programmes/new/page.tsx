import { guessKind } from "@/lib/programme-kind";
import type { Metadata } from "next";
import { Alert, Card, CardBody, EmptyState, ButtonLink, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { addMinutes, parseDateKey, toInputDateTime } from "@/lib/time";
import { prisma } from "@/lib/db";
import { inviter } from "@/lib/invitations";
import { resolveExecutive } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { mapsReady } from "@/server/google-maps";
import { getDictionary } from "@/i18n/server";
import { ProgrammeForm } from "../programme-form";
import { choosesPeople } from "@/lib/programme-privacy";
import { getTravelDefaults } from "@/server/system-settings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).programmeForm.newTitle };
}

export default async function NewProgrammePage({ searchParams }: PageProps<"/programmes/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const t = (await getDictionary()).programmeForm;
  // "Add to schedule" from an accepted invitation: the form starts with its details.
  const invitationId = typeof sp.invitation === "string" && /^[0-9a-f-]{36}$/i.test(sp.invitation) ? sp.invitation : null;
  const inv = invitationId ? await prisma.eventInvitation.findUnique({ where: { id: invitationId } }) : null;
  const visible = inv ? await visibleExecutiveIds(user) : null;
  const fromInvitation = inv && inv.status === "ACCEPTED" && !inv.programmeId && (!visible || visible.includes(inv.executiveId)) ? inv : null;
  const { executive, executives } = await resolveExecutive(user, fromInvitation?.executiveId ?? sp.exec);
  if (!executive) {
    return <EmptyState title={t.noExecutive} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;
  }
  const [venues, google, defaults] = await Promise.all([venueOptions(), mapsReady(), getTravelDefaults()]);
  // The length set in System configuration → Travel, from 10:00.
  const firstEnd = `${String(10 + Math.floor(defaults.programmeMinutes / 60)).padStart(2, "0")}:${String(defaults.programmeMinutes % 60).padStart(2, "0")}`;
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : "";
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t.newTitle}
        description={t.newDesc}
        back={fromInvitation ? { href: `/invitations/${fromInvitation.id}`, label: t.backInvitation } : { href: "/programmes", label: t.backList }}
      />
      {invitationId && !fromInvitation && (
        <div className="mb-4">
          <Alert tone="warning">{t.badInvitation}</Alert>
        </div>
      )}
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ProgrammeForm
            invitationId={fromInvitation?.id}
            cancelHref={fromInvitation ? `/invitations/${fromInvitation.id}` : "/programmes"}
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            google={google}
            privacyChoice={choosesPeople(user.role)}
            values={
              fromInvitation
                ? {
                    executiveId: fromInvitation.executiveId,
                    title: fromInvitation.eventTitle,
                    venueId: fromInvitation.venueId ?? "",
                    officialStart: toInputDateTime(fromInvitation.eventStart),
                    officialEnd: toInputDateTime(fromInvitation.eventEnd ?? (fromInvitation.eventStart ? addMinutes(fromInvitation.eventStart, defaults.programmeMinutes) : null)),
                    status: "PLANNED",
                    kind: guessKind(fromInvitation.eventTitle),
                    contacts: [{ name: inviter(fromInvitation).slice(0, 120), role: "Organiser", phone: fromInvitation.contactPhone ?? "" }],
                    description: [fromInvitation.place && !fromInvitation.venueId ? `Place: ${fromInvitation.place}` : null, fromInvitation.reference ? `Invitation ref. ${fromInvitation.reference}` : null].filter(Boolean).join("\n"),
                    notes: fromInvitation.notes ?? "",
                  }
                : {
                    executiveId: executive.id,
                    title: "",
                    venueId: typeof sp.venue === "string" ? sp.venue : "",
                    officialStart: date ? `${date}T10:00` : "",
                    officialEnd: date ? `${date}T${firstEnd}` : "",
                    status: "PLANNED",
                    kind: "OFFICIAL",
                    contacts: [],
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
