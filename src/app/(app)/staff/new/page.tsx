// Add a staff member without a login: a driver (personal or relief) or another helper.
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { getDictionary } from "@/i18n/server";
import { StaffForm } from "../staff-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.addStaff };
}

export default async function NewStaffPage({ searchParams }: PageProps<"/staff/new">) {
  const [user, t] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const s = t.staff;
  const work = (await searchParams).work;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={s.addStaff} description={s.addStaffDesc} back={{ href: "/staff", label: s.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <StaffForm values={{ name: "", phone: "", isDriver: work !== "other", designation: "", kind: "PERSONAL", licenceNumber: "", licenceExpiry: "", notes: "", active: true }} />
        </CardBody>
      </Card>
      {USER_MANAGERS.includes(user.role) && (
        <p className="mt-4 text-center text-sm text-muted">
          {s.needsLogin}{" "}
          <Link href="/settings/users" className="font-semibold text-ink underline-offset-2 hover:underline">
            {s.needsLoginLink}
          </Link>
        </p>
      )}
    </div>
  );
}
