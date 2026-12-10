import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { DriverForm } from "../../fleet-forms";

export const metadata: Metadata = { title: "Add driver" };

export default async function NewDriverPage() {
  await requireUser(MANAGERS);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add driver" back={{ href: "/travel/fleet", label: "Drivers & vehicles" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <DriverForm values={{ name: "", phone: "", licenceNumber: "", licenceExpiry: "", notes: "", active: true }} />
        </CardBody>
      </Card>
    </div>
  );
}
