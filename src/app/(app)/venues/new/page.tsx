import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { mapsReady } from "@/server/google-maps";
import { VenueForm } from "../venue-form";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).venues.form.addTitle };
}

export default async function NewVenuePage() {
  await requireUser(MANAGERS);
  const t = (await getDictionary()).venues.form;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.addTitle} back={{ href: "/venues", label: t.back }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <VenueForm google={await mapsReady()} values={{ name: "", address: "", district: "", state: "", country: "India", latitude: "", longitude: "", contactName: "", contactPhone: "", notes: "" }} />
        </CardBody>
      </Card>
    </div>
  );
}
