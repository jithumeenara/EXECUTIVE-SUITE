import type { Metadata } from "next";
import { Card, CardBody, EmptyState, ButtonLink, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { parseDateKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { ProgrammeForm } from "../programme-form";

export const metadata: Metadata = { title: "New programme" };

export default async function NewProgrammePage({ searchParams }: PageProps<"/programmes/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) {
    return <EmptyState title="Add the executive's profile first" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />;
  }
  const venues = await venueOptions();
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : "";
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New programme" description="Enter the official times given by the organisers." back={{ href: "/programmes", label: "Programmes" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ProgrammeForm
            cancelHref="/programmes"
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            values={{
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
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
