// A staff member without a login: their details, Telegram link and (drivers) recent trips.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Send } from "lucide-react";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { formatDateTime, toInputDate } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { EndTelegramButton, StaffForm } from "../staff-form";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

async function load(id: string) {
  if (!isUuid(id)) return null;
  return prisma.driver.findUnique({ where: { id }, include: { telegramLink: { select: { linkedAt: true } } } });
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.title };
}

export default async function StaffMemberPage({ params }: PageProps<"/staff/[id]">) {
  const [user, t, locale] = await Promise.all([requireUser(MANAGERS), getDictionary(), getLocale()]);
  const s = t.staff;
  const { id } = await params;
  const execIds = await visibleExecutiveIds(user);
  // A PA with no executive yet sees no staff (as on the list).
  if (execIds !== null && execIds.length === 0) notFound();
  const d = await load(id);
  if (!d) notFound();
  // Recent trips: only those of executives this user may see.
  const trips = d.isDriver
    ? await prisma.journeySegment.findMany({
        where: { driverId: id, journey: await executiveFilter(user) },
        orderBy: { departAt: "desc" },
        take: 10,
        select: { id: true, departAt: true, fromPlace: true, toPlace: true, journeyId: true },
      })
    : [];
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title={d.name} description={d.isDriver ? [d.kind === "RELIEF" ? s.relief : s.personal, d.designation].filter(Boolean).join(" · ") : (d.designation ?? s.otherStaff)} back={{ href: "/staff", label: s.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <StaffForm
            values={{
              id: d.id,
              name: d.name,
              phone: openField(d.phoneSealed, FIELD.driverPhone) ?? "",
              isDriver: d.isDriver,
              designation: d.designation ?? "",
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
                    <span className="block text-muted">{formatDateTime(trip.departAt)}</span>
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
