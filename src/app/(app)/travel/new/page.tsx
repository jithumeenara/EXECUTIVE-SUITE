import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { effectiveEnd } from "@/lib/conflicts";
import { addMinutes, formatTime, parseDateKey, toInputDateTime } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { fleetOptions, programmeOptions } from "@/server/options";
import { JourneyForm } from "../journey-form";

export const metadata: Metadata = { title: "Plan journey" };

export default async function NewJourneyPage({ searchParams }: PageProps<"/travel/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);

  // Pre-fill from "Plan travel" links: ?from=<programme>&to=<programme>
  const ids = [str(sp.from), str(sp.to)].filter((v): v is string => Boolean(v && /^[0-9a-f-]{36}$/i.test(v)));
  const linked = ids.length ? await prisma.programme.findMany({ where: { id: { in: ids } }, include: { venue: true } }) : [];
  const from = linked.find((p) => p.id === str(sp.from));
  const to = linked.find((p) => p.id === str(sp.to));

  const { executive, executives } = await resolveExecutive(user, from?.executiveId ?? to?.executiveId ?? sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" />;
  const [programmes, fleet] = await Promise.all([programmeOptions(user, executive.id), fleetOptions()]);

  const date = str(sp.date) && parseDateKey(str(sp.date)!) ? str(sp.date) : null;
  const departure = from ? effectiveEnd(from) : null;
  const hint = to ? `Must arrive by ${formatTime(addMinutes(to.officialStart, -executive.defaultBufferMinutes))} to keep the ${executive.defaultBufferMinutes}-min buffer` : undefined;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Plan journey" description="Times are checked against the connected programmes." back={{ href: "/travel", label: "Travel" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <JourneyForm
            fleet={fleet}
            cancelHref="/travel"
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            programmes={programmes}
            hint={hint}
            values={{
              executiveId: executive.id,
              fromProgrammeId: from?.id ?? "",
              toProgrammeId: to?.id ?? "",
              origin: from?.venue ? [from.venue.name, from.venue.district].filter(Boolean).join(", ") : "",
              destination: to?.venue ? [to.venue.name, to.venue.district].filter(Boolean).join(", ") : "",
              plannedDeparture: departure ? toInputDateTime(departure) : date ? `${date}T08:00` : "",
              plannedArrival: "",
              status: "PLANNED",
              notes: "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
