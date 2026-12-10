import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { VenueForm } from "../../venue-form";
import { deleteVenue } from "../../actions";

export const metadata: Metadata = { title: "Edit venue" };

export default async function EditVenuePage({ params }: PageProps<"/venues/[id]/edit">) {
  await requireUser(MANAGERS);
  const { id } = await params;
  const v = await prisma.venue.findUnique({ where: { id } }).catch(() => null);
  if (!v) notFound();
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
      <form action={deleteVenue} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={v.id} />
        <ConfirmSubmit message="Delete this venue? Programmes at this venue will show 'No venue'.">Delete venue</ConfirmSubmit>
      </form>
    </div>
  );
}
