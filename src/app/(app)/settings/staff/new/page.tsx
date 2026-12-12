// Settings → Staff → Add: a staff member without a login (driver, gunman, assistant…).
import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, CardBody, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { getDictionary, getLocale } from "@/i18n/server";
import { staffCategories } from "@/server/staff-categories";
import { StaffForm } from "../staff-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.addStaff };
}

export default async function NewStaffPage({ searchParams }: PageProps<"/settings/staff/new">) {
  const [user, t, locale] = await Promise.all([requireUser(USER_MANAGERS), getDictionary(), getLocale()]);
  const s = t.staff;
  const categories = await staffCategories(locale);
  const asked = (await searchParams).category;
  // Nothing is chosen unless the link asks for a category (an id, or "driver" from the fleet page:
  // the first driving one), so a gunman is never saved as a driver by mistake.
  const chosen = (asked === "driver" ? categories.find((c) => c.drives) : categories.find((c) => c.id === asked))?.id ?? "";
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={s.addStaff} description={s.addStaffDesc} back={{ href: "/settings/staff", label: s.title }} />
      {categories.length > 0 ? (
        <Card>
          <CardBody className="pt-4 sm:pt-5">
            <StaffForm categories={categories} canAddCategory={user.role === "superadmin"} values={{ categoryId: chosen, name: "", phone: "", kind: "PERSONAL", licenceNumber: "", licenceExpiry: "", notes: "", active: true }} />
          </CardBody>
        </Card>
      ) : (
        <Alert tone="warning" title={s.noCategories}>
          {user.role === "superadmin" ? (
            <Link href="/settings/system#section-staff-categories" className="font-semibold underline">
              {s.addCategories}
            </Link>
          ) : (
            s.askForCategories
          )}
        </Alert>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        {s.needsLogin}{" "}
        <Link href="/settings/users" className="font-semibold text-ink underline-offset-2 hover:underline">
          {s.needsLoginLink}
        </Link>
      </p>
    </div>
  );
}
