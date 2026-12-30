import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { todayKey } from "@/lib/time";
import { usualCar } from "@/server/day-cars";
import { DropVehiclePhoto, SwitchButton, VehicleForm } from "../../forms";
import { carOffices } from "../../offices";
import { VehiclePapers } from "../../papers";
import "@/app/people.css";

export default signedIn(async function VehiclePage({ params }: PageProps<"/settings/people/vehicle/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const v = await prisma.vehicle.findUnique({ where: { id }, include: { offices: { select: { baseId: true } }, papers: { orderBy: { createdAt: "asc" }, select: { id: true, kind: true, label: true, validUntil: true, storageKey: true, version: true } } } });
  if (!v) notFound();
  const drivers = await prisma.person.findMany({ where: { role: "driver", OR: [{ active: true }, { id: v.defaultDriverId ?? "00000000-0000-0000-0000-000000000000" }] }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const t = await getDictionary();
  const w = t.people;
  return (
    <>
      <PageHeader title={v.name} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>
        {v.active ? null : <p className="tag tag-off" style={{ marginLeft: 0 }}>{w.off}</p>}
        <VehicleForm vehicle={{ id: v.id, name: v.name, number: v.number ?? "", driver: v.defaultDriverId ?? "", version: v.version, photo: v.photoKey ? `/api/vehicle-photo/${v.id}?v=${v.photoAt?.getTime() ?? 0}` : null, offices: v.offices.map((o) => o.baseId) }} offices={await carOffices(t)} usual={(await usualCar()).vehicleId === v.id} drivers={drivers} />
        {v.photoKey ? <DropVehiclePhoto id={v.id} name={v.name} version={v.version} /> : null}
        <SectionTitle>{w.papers}</SectionTitle>
        <VehiclePapers vehicle={v.id} today={todayKey()} papers={v.papers.map(({ storageKey, validUntil, ...p }) => ({ ...p, until: validUntil?.toISOString().slice(0, 10) ?? "", file: storageKey !== null }))} />
        <SectionTitle>{v.active ? w.switchOff : w.switchOn}</SectionTitle>
        <Note>{w.vehicleOffNote}</Note>
        <div className="mt-[12px] form-card">
          <SwitchButton kind="vehicle" id={v.id} active={v.active} />
        </div>
      </PageBody>
    </>
  );
});
