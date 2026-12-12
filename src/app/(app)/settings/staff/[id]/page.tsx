// Settings → Staff → one person without a login: details, Telegram link and (drivers) recent trips.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Send } from "lucide-react";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { USER_MANAGERS } from "@/lib/permissions";
import { FIELD, openField } from "@/lib/field-crypto";
import { formatTime, toInputDate } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate, shortDay } from "@/i18n/dates";
import { CATEGORY_SELECT, categoryView, staffCategories } from "@/server/staff-categories";
import { EndTelegramButton, StaffForm } from "../staff-form";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.title };
}

export default async function StaffMemberPage({ params }: PageProps<"/settings/staff/[id]">) {
  const [user, t, locale] = await Promise.all([requireUser(USER_MANAGERS), getDictionary(), getLocale()]);
  const s = t.staff;
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [d, categories] = await Promise.all([
    prisma.driver.findUnique({ where: { id }, include: { telegramLink: { select: { linkedAt: true } }, category: { select: CATEGORY_SELECT } } }),
    staffCategories(locale),
  ]);
  if (!d) notFound();
  const category = d.category ? categoryView(d.category, locale) : null;
  // Recent trips: only those of executives this user may see.
  const trips = d.isDriver
    ? await prisma.journeySegment.findMany({
        where: { driverId: id, journey: await executiveFilter(user) },
        orderBy: { departAt: "desc" },
        take: 10,
        select: { id: true, departAt: true, fromPlace: true, toPlace: true, journeyId: true },
      })
    : [];
  const subtitle = [category?.label, d.isDriver && d.kind === "RELIEF" ? s.relief : null].filter(Boolean).join(" · ");
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title={d.name} description={subtitle || undefined} back={{ href: "/settings/staff", label: s.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <StaffForm
            categories={categories}
            canAddCategory={user.role === "superadmin"}
            values={{
              id: d.id,
              categoryId: d.categoryId ?? "",
              name: d.name,
              phone: openField(d.phoneSealed, FIELD.driverPhone) ?? "",
              kind: d.kind,
              licenceNumber: openField(d.licenceNumberSealed, FIELD.driverLicence) ?? "",
              licenceExpiry: toInputDate(d.licenceExpiry),
              notes: d.notes ?? "",
              active: d.active,
              shownAt: d.updatedAt.toISOString(),
            }}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Telegram" icon={<Send aria-hidden="true" />} />
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">{d.telegramLink ? fmt(s.telegramLinked, { date: shortDate(d.telegramLink.linkedAt, locale) }) : s.telegramHow}</p>
          {d.telegramLink && <EndTelegramButton id={d.id} />}
        </CardBody>
      </Card>

      {d.isDriver && (
        <Card>
          <CardHeader title={s.trips} />
          <CardBody>
            {trips.length === 0 ? (
              <p className="text-sm text-muted">{s.noTrips}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {trips.map((trip) => (
                  <li key={trip.id} className="py-2.5">
                    <Link href={`/travel/${trip.journeyId}`} className="font-semibold hover:underline">
                      {trip.fromPlace} → {trip.toPlace}
                    </Link>
                    <span className="block text-muted">{shortDay(trip.departAt, locale)} · {formatTime(trip.departAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
