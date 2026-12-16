import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { effectiveEnd, gapKey } from "@/lib/conflicts";
import { estimateGaps } from "@/server/travel-estimates";
import { addMinutes, formatTime, parseDateKey, toInputDateTime } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { fleetOptions, programmeOptions } from "@/server/options";
import { JourneyForm } from "../journey-form";

export const metadata: Metadata = { title: "Plan journey" };

export default async function NewJourneyPage({ searchParams }: PageProps<"/travel/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);

  // Only programmes this person may see: an id in the address is not a permission.
  // Pre-fill from "Plan travel" links: ?from=<programme>&to=<programme>
  const ids = [str(sp.from), str(sp.to)].filter((v): v is string => Boolean(v && /^[0-9a-f-]{36}$/i.test(v)));
  const linked = ids.length ? await prisma.programme.findMany({ where: { id: { in: ids }, ...(await executiveFilter(user)) }, include: { venue: true, breakAfter: { select: { minutes: true } } } }) : [];
  const asked = (id: unknown) => linked.find((p) => p.id === str(id));

  const { executive, executives } = await resolveExecutive(user, asked(sp.from)?.executiveId ?? asked(sp.to)?.executiveId ?? sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" />;
  // Both of the same executive, the one shown in the form.
  const [from, to] = [asked(sp.from), asked(sp.to)].map((p) => (p?.executiveId === executive.id ? p : undefined));
  const [programmes, fleet] = await Promise.all([programmeOptions(user, executive.id), fleetOptions()]);

  const date = str(sp.date) && parseDateKey(str(sp.date)!) ? str(sp.date) : null;
  const departure = from ? addMinutes(effectiveEnd(from), from.breakAfter?.minutes ?? 0) : null;
  // Arrival is filled in only from the PA's own travel time, never from a guess.
  const own = from && to ? (await estimateGaps([from, to].map((p) => ({ id: p.id, start: p.officialStart, status: p.status, venueId: p.venueId, venue: p.venue })), new Set()))[gapKey(from.id, to.id)] : undefined;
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
              plannedArrival: departure && own?.source === "own" ? toInputDateTime(addMinutes(departure, own.minutes)) : "",
              status: "PLANNED",
              notes: "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
