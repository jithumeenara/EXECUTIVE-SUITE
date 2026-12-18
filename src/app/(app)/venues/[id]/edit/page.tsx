import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatTime } from "@/lib/time";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import { mapsReady } from "@/server/google-maps";
import { VenueForm } from "../../venue-form";
import { deleteVenue } from "../../actions";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).venues.form.editTitle };
}

export default async function EditVenuePage({ params }: PageProps<"/venues/[id]/edit">) {
  const [user, dict, locale] = await Promise.all([requireUser(MANAGERS), getDictionary(), getLocale()]);
  const t = dict.venues;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const { id } = await params;
  const v = await prisma.venue.findUnique({ where: { id } }).catch(() => null);
  if (!v) notFound();
  // Programmes here, only for executives this user may see.
  const programmes = await prisma.programme.findMany({
    where: { venueId: v.id, ...(await executiveFilter(user)), AND: [fullWhere(user)] },
    orderBy: { officialStart: "desc" },
    take: 20,
    select: { id: true, title: true, officialStart: true, status: true },
  });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.form.editTitle} back={{ href: "/venues", label: t.form.back }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <VenueForm
            google={await mapsReady()}
            values={{
              id: v.id,
              name: v.name,
              address: v.address ?? "",
              district: v.district ?? "",
              state: v.state ?? "",
              // Venues made before the country was asked are in India.
              country: v.country ?? "India",
              placeId: v.placeId ?? "",
              latitude: v.latitude?.toString() ?? "",
              longitude: v.longitude?.toString() ?? "",
              contactName: v.contactName ?? "",
              contactPhone: v.contactPhone ?? "",
              notes: v.notes ?? "",
            }}
          />
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader title={t.edit.here} description={programmes.length ? fmt(t.edit.latest, { count: programmes.length }) : undefined} />
        <CardBody>
          {programmes.length === 0 ? (
            <p className="text-sm text-muted">{t.edit.noProgrammes}</p>
          ) : (
            <ul className="divide-y divide-line">
              {programmes.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/programmes/${p.id}`} className="min-w-0 hover:underline">
                    <span className="block font-semibold">{p.title}</span>
                    <span className="text-muted">{dt(p.officialStart)}</span>
                  </Link>
                  <Badge tone={PROGRAMME_STATUS[p.status].tone}>{dict.status[p.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      <LockForm action={deleteVenue} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={v.id} />
        <ConfirmSubmit message={t.edit.confirmDelete}>{t.edit.delete}</ConfirmSubmit>
      </LockForm>
    </div>
  );
}
