import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatDateTime } from "@/lib/time";
import { prisma } from "@/lib/db";
import { VenueForm } from "../../venue-form";
import { deleteVenue } from "../../actions";

export const metadata: Metadata = { title: "Edit venue" };

export default async function EditVenuePage({ params }: PageProps<"/venues/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const v = await prisma.venue.findUnique({ where: { id } }).catch(() => null);
  if (!v) notFound();
  // Programmes here, only for executives this user may see.
  const programmes = await prisma.programme.findMany({
    where: { venueId: v.id, ...(await executiveFilter(user)) },
    orderBy: { officialStart: "desc" },
    take: 20,
    select: { id: true, title: true, officialStart: true, status: true },
  });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit venue" back={{ href: "/venues", label: "Venues" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <VenueForm
            values={{
              id: v.id,
              name: v.name,
              address: v.address ?? "",
              district: v.district ?? "",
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
        <CardHeader title="Programmes held here" description={programmes.length ? `Latest ${programmes.length}` : undefined} />
        <CardBody>
          {programmes.length === 0 ? (
            <p className="text-sm text-muted">No programmes at this venue yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {programmes.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/programmes/${p.id}`} className="min-w-0 hover:underline">
                    <span className="block font-semibold">{p.title}</span>
                    <span className="text-muted">{formatDateTime(p.officialStart)}</span>
                  </Link>
                  <Badge tone={PROGRAMME_STATUS[p.status].tone}>{PROGRAMME_STATUS[p.status].label}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      <LockForm action={deleteVenue} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={v.id} />
        <ConfirmSubmit message="Delete this venue? Programmes at this venue will show 'No venue'.">Delete venue</ConfirmSubmit>
      </LockForm>
    </div>
  );
}
