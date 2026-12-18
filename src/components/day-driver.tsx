import "server-only";
import { CarFront } from "lucide-react";
import { DayDriverEditor } from "@/app/(app)/programmes/day-driver-editor";
import { CallButton } from "@/components/call-buttons";
import { getCurrentUser } from "@/lib/authz";
import { canFillDay } from "@/lib/day-people";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { USER_MANAGERS } from "@/lib/permissions";
import { istDayRange, todayKey } from "@/lib/time";
import { driversOfDay } from "@/server/day-drivers";
import { fmt } from "@/i18n";
import { longDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";

/**
 * Who drives on this day, above the people who go along: the usual driver by himself, or the one
 * chosen for this day. With a Call button; only for people who may open this executive's trips.
 */
export async function DayDriverRow({ executiveId, date, empty, canManage }: { executiveId: string; date: string; empty: boolean; canManage: boolean }) {
  const today = todayKey();
  const canEdit = canManage && canFillDay(date, today);
  const d = (await driversOfDay(date, [executiveId])).get(executiveId);
  // Nothing on the day, or nobody chosen and nothing to do about it here.
  if (empty || (!d && !canEdit)) return null;
  const locale = await getLocale();
  const t = dictionaryFor(locale).dayDriver;
  const [drivers, row, user] = await Promise.all([
    canEdit ? prisma.driver.findMany({ where: { active: true, isDriver: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    d?.driver && !d.gone && date >= today ? prisma.driver.findUnique({ where: { id: d.driver.id }, select: { phoneSealed: true } }) : null,
    canEdit ? getCurrentUser() : null,
  ]);
  const phone = openField(row?.phoneSealed ?? null, FIELD.driverPhone);
  return (
    <div className="flex items-center gap-2 text-sm">
      <CarFront className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <p className="min-w-0 flex-1 break-words">
        <span className="text-muted">{date === today ? t.today : t.label}: </span>
        {d?.driver ? <span className="font-semibold">{d.driver.name}</span> : <span className="text-muted">{d ? t.noDriver : t.none}</span>}
        {d?.gone && <span className="font-semibold text-warning-600"> · {t.notHere}</span>}
      </p>
      {phone && d?.driver && (
        <CallButton phone={phone} label={fmt(t.call, { name: d.driver.name })} className="shrink-0 max-sm:size-[44px] max-sm:rounded-full! max-sm:px-0! print:hidden">
          <span className="max-sm:sr-only">{t.callShort}</span>
        </CallButton>
      )}
      {canEdit && (
        <DayDriverEditor
          executiveId={executiveId}
          date={date}
          description={longDay(istDayRange(date).start, locale)}
          drivers={drivers}
          was={d ? (d.driver?.id ?? "none") : ""}
          hasUsual={d?.hasUsual ?? false}
          mayEveryDay={date >= today}
          addsStaff={USER_MANAGERS.includes(user?.role ?? "staff")}
        />
      )}
    </div>
  );
}
