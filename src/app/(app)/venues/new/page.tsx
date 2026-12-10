import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { VenueForm } from "../venue-form";

export const metadata: Metadata = { title: "Add venue" };

export default async function NewVenuePage() {
  await requireUser(MANAGERS);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add venue" back={{ href: "/venues", label: "Venues" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <VenueForm values={{ name: "", address: "", district: "", latitude: "", longitude: "", contactName: "", contactPhone: "", notes: "" }} />
        </CardBody>
      </Card>
    </div>
  );
}
