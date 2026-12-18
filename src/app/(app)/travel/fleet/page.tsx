import type { Metadata } from "next";
import Link from "next/link";
import { Car, Plus, UserRound } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { FIELD, maskPhone, openField } from "@/lib/field-crypto";
import { VEHICLE_DOCUMENTS } from "@/lib/fleet";
import { ExpiryBadge } from "./expiry-badge";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).travel.fleet.title };
}

export default async function FleetPage() {
  const [user, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const tr = dict.travel;
  const t = tr.fleet;
  // Staff (drivers included) are added and edited in Settings → Staff by administrators only.
  const staffAdmin = USER_MANAGERS.includes(user.role);
  const [drivers, vehicles] = await Promise.all([
    prisma.driver.findMany({ where: { isDriver: true }, orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { segments: true } } } }),
    prisma.vehicle.findMany({ orderBy: [{ active: "desc" }, { registration: "asc" }], include: { defaultDriver: { select: { name: true } }, _count: { select: { segments: true } } } }),
  ]);

  return (
    <>
      <PageHeader title={t.title} description={t.desc} back={{ href: "/travel", label: tr.title }} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={t.drivers}
            icon={<UserRound />}
            description={fmt(t.active, { count: drivers.filter((d) => d.active).length })}
            action={
              staffAdmin && (
                <ButtonLink href="/settings/staff/new?category=driver" variant="secondary" size="sm">
                  <Plus className="size-4" aria-hidden="true" /> {t.addDriver}
                </ButtonLink>
              )
            }
          />
          <CardBody>
            {drivers.length === 0 ? (
              <p className="text-sm text-muted">{t.noDrivers}</p>
            ) : (
              <ul className="divide-y divide-line">
                {drivers.map((d) => (
                  <li key={d.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {staffAdmin ? (
                        <Link href={`/settings/staff/${d.id}`} className="font-semibold hover:underline">
                          {d.name}
                        </Link>
                      ) : (
                        <span className="font-semibold">{d.name}</span>
                      )}
                      {!d.active && <Badge>{t.inactive}</Badge>}
                    </div>
                    <p className="text-sm text-muted">
                      {maskPhone(openField(d.phoneSealed, FIELD.driverPhone)) ?? t.noPhone} · {d._count.segments === 1 ? t.oneTrip : fmt(t.trips, { count: d._count.segments })}
                    </p>
                    {d.active && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        <ExpiryBadge label={t.licence} date={d.licenceExpiry} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={t.vehicles}
            icon={<Car />}
            description={fmt(t.active, { count: vehicles.filter((v) => v.active).length })}
            action={
              <ButtonLink href="/travel/fleet/vehicles/new" variant="secondary" size="sm">
                <Plus className="size-4" aria-hidden="true" /> {t.addVehicle}
              </ButtonLink>
            }
          />
          <CardBody>
            {vehicles.length === 0 ? (
              <p className="text-sm text-muted">{t.noVehicles}</p>
            ) : (
              <ul className="divide-y divide-line">
                {vehicles.map((v) => (
                  <li key={v.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/travel/fleet/vehicles/${v.id}`} className="font-semibold tabular-nums hover:underline">
                        {v.registration}
                      </Link>
                      {!v.active && <Badge>{t.inactive}</Badge>}
                    </div>
                    <p className="text-sm text-muted">
                      {[v.model, v.seats && fmt(t.seats, { count: v.seats }), v.defaultDriver && fmt(t.usually, { name: v.defaultDriver.name })].filter(Boolean).join(" · ") || t.noDetails}
                    </p>
                    {v.active && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {VEHICLE_DOCUMENTS.map((doc) => (
                          <ExpiryBadge key={doc.field} label={t.docs[doc.field]} date={v[doc.field]} />
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
