import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import { effectiveEnd, gapKey } from "@/lib/conflicts";
import { estimateGaps } from "@/server/travel-estimates";
import { addMinutes, formatTime, istDateKey, parseDateKey, toInputDateTime, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { driverOfDay } from "@/server/day-drivers";
import { fleetOptions, programmeOptions } from "@/server/options";
import { JourneyForm } from "../journey-form";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).travel.newPage.title };
}

export default async function NewJourneyPage({ searchParams }: PageProps<"/travel/new">) {
  const [user, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = dict.travel.newPage;
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);

  // Only programmes this person may see: an id in the address is not a permission.
  // Pre-fill from "Plan travel" links: ?from=<programme>&to=<programme>
  const ids = [str(sp.from), str(sp.to)].filter((v): v is string => Boolean(v && /^[0-9a-f-]{36}$/i.test(v)));
  const linked = ids.length ? await prisma.programme.findMany({ where: { id: { in: ids }, ...(await executiveFilter(user)), AND: [fullWhere(user)] }, include: { venue: true, breakAfter: { select: { minutes: true } } } }) : [];
  const asked = (id: unknown) => linked.find((p) => p.id === str(id));

  const { executive, executives } = await resolveExecutive(user, asked(sp.from)?.executiveId ?? asked(sp.to)?.executiveId ?? sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} />;
  // Both of the same executive, the one shown in the form.
  const [from, to] = [asked(sp.from), asked(sp.to)].map((p) => (p?.executiveId === executive.id ? p : undefined));
  const [programmes, fleet] = await Promise.all([programmeOptions(user, executive.id), fleetOptions()]);

  const date = str(sp.date) && parseDateKey(str(sp.date)!) ? str(sp.date) : null;
  const day = date ?? (from ?? to ? istDateKey((from ?? to)!.officialStart) : todayKey());
  const driver = await driverOfDay(executive.id, day);
  const departure = from ? addMinutes(effectiveEnd(from), from.breakAfter?.minutes ?? 0) : null;
  // Arrival is filled in only from the PA's own travel time, never from a guess.
  const own = from && to ? (await estimateGaps([from, to].map((p) => ({ id: p.id, start: p.officialStart, status: p.status, venueId: p.venueId, venue: p.venue })), new Set()))[gapKey(from.id, to.id)] : undefined;
  const hint = to ? fmt(t.hint, { time: formatTime(addMinutes(to.officialStart, -executive.defaultBufferMinutes)), min: executive.defaultBufferMinutes }) : undefined;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.title} description={t.desc} back={{ href: "/travel", label: dict.travel.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <JourneyForm
            fleet={fleet}
            driverId={driver?.id}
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
