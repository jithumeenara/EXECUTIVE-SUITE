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

export const metadata: Metadata = { title: "Drivers & vehicles" };

export default async function FleetPage() {
  const user = await requireUser(MANAGERS);
  // Staff (drivers included) are added and edited in Settings → Staff by administrators only.
  const staffAdmin = USER_MANAGERS.includes(user.role);
  const [drivers, vehicles] = await Promise.all([
    prisma.driver.findMany({ where: { isDriver: true }, orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { segments: true } } } }),
    prisma.vehicle.findMany({ orderBy: [{ active: "desc" }, { registration: "asc" }], include: { defaultDriver: { select: { name: true } }, _count: { select: { segments: true } } } }),
  ]);

  return (
    <>
      <PageHeader title="Drivers & vehicles" description="The office's drivers and cars. Pick them when planning a car leg." back={{ href: "/travel", label: "Travel" }} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Drivers"
            icon={<UserRound />}
            description={`${drivers.filter((d) => d.active).length} active`}
            action={
              staffAdmin && (
                <ButtonLink href="/settings/staff/new?category=driver" variant="secondary" size="sm">
                  <Plus className="size-4" aria-hidden="true" /> Add driver
                </ButtonLink>
              )
            }
          />
          <CardBody>
            {drivers.length === 0 ? (
              <p className="text-sm text-muted">No drivers yet. Add the drivers you book often; their phone numbers are stored encrypted.</p>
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
                      {!d.active && <Badge>Inactive</Badge>}
                    </div>
                    <p className="text-sm text-muted">
                      {maskPhone(openField(d.phoneSealed, FIELD.driverPhone)) ?? "No phone"} · {d._count.segments} trip{d._count.segments === 1 ? "" : "s"}
                    </p>
                    {d.active && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        <ExpiryBadge label="Licence" date={d.licenceExpiry} />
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
            title="Vehicles"
            icon={<Car />}
            description={`${vehicles.filter((v) => v.active).length} active`}
            action={
              <ButtonLink href="/travel/fleet/vehicles/new" variant="secondary" size="sm">
                <Plus className="size-4" aria-hidden="true" /> Add vehicle
              </ButtonLink>
            }
          />
          <CardBody>
            {vehicles.length === 0 ? (
              <p className="text-sm text-muted">No vehicles yet. Add cars with their insurance, fitness, PUC and permit dates to get reminders.</p>
            ) : (
              <ul className="divide-y divide-line">
                {vehicles.map((v) => (
                  <li key={v.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/travel/fleet/vehicles/${v.id}`} className="font-semibold tabular-nums hover:underline">
                        {v.registration}
                      </Link>
                      {!v.active && <Badge>Inactive</Badge>}
                    </div>
                    <p className="text-sm text-muted">
                      {[v.model, v.seats && `${v.seats} seats`, v.defaultDriver && `usually ${v.defaultDriver.name}`].filter(Boolean).join(" · ") || "No details"}
                    </p>
                    {v.active && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {VEHICLE_DOCUMENTS.map((doc) => (
                          <ExpiryBadge key={doc.field} label={doc.label} date={v[doc.field]} />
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
