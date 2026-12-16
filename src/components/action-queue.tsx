// Today page "Needs you": the questions a PA would otherwise have to chase, each one line with its
// buttons. Every button posts to an existing, authorised Server Action; nothing changes official times.
import Link from "next/link";
import { BellRing, CalendarCheck, CarFront, CheckSquare, Clock, FileWarning, Mail, OctagonAlert, PlayCircle } from "lucide-react";
import { Card, CardBody, CardHeader, buttonClass, cn } from "@/components/ui";
import { LockForm, QuickActionForm } from "@/components/form";
import type { QueueItem } from "@/lib/action-queue";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { changeProgrammeStatus, confirmProgrammeHeld, extendProgramme } from "@/app/(app)/programmes/actions";
import { setPickupStatus } from "@/app/(app)/travel/actions";

type Q = Dictionary["queue"];

function Hidden({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
}

/** A sentence with the programme title as a link in place of {title}. */
function WithTitle({ text, id, title }: { text: string; id: string; title: string }) {
  const [before, after = ""] = text.split("{title}");
  return (
    <>
      {before}
      <Link href={`/programmes/${id}`} className="hover:underline">
        {title}
      </Link>
      {after}
    </>
  );
}

function Row({ icon, tone, title, hint, actions }: { icon: React.ReactNode; tone: "danger" | "warning" | "info"; title: React.ReactNode; hint?: React.ReactNode; actions?: React.ReactNode }) {
  const color = tone === "danger" ? "text-brand-600" : tone === "warning" ? "text-warning-600" : "text-info-600";
  return (
    <li className="flex flex-col gap-2 py-3 @lg:flex-row @lg:items-center @lg:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={cn("mt-0.5 shrink-0 [&>svg]:size-[18px]", color)} aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-semibold">{title}</p>
          {hint && <p className="text-muted">{hint}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 pl-[30px] @lg:shrink-0 @lg:justify-end @lg:pl-0">{actions}</div>}
    </li>
  );
}

function OpenLink({ href, q }: { href: string; q: Q }) {
  return (
    <Link href={href} className={buttonClass("secondary", "sm")}>
      {q.open}
    </Link>
  );
}

function Item({ item, q, exec, first }: { item: QueueItem; q: Q; exec?: string; /** Only the first item's button is red. */ first: boolean }) {
  const main = buttonClass(first ? "primary" : "secondary", "sm");
  switch (item.kind) {
    case "finish": {
      const p = item.programme;
      return (
        <Row
          icon={<Clock />}
          tone="warning"
          title={<WithTitle text={q.finishQ} id={p.id} title={p.title} />}
          hint={fmt(q.finishHint, { time: formatTime(item.endedAt) })}
          actions={
            <>
              <QuickActionForm action={changeProgrammeStatus}>
                <Hidden values={{ id: p.id, to: "COMPLETED" }} />
                <button className={main} aria-label={`${q.completed}: ${p.title}`}>
                  {q.completed}
                </button>
              </QuickActionForm>
              {[15, 30].map((m) => (
                <QuickActionForm key={m} action={extendProgramme}>
                  <Hidden values={{ id: p.id, minutes: String(m), end: item.endedAt.toISOString() }} />
                  <button className={buttonClass("secondary", "sm")} aria-label={fmt(q.plusLabel, { m, title: p.title })}>
                    {fmt(q.plus, { m })}
                  </button>
                </QuickActionForm>
              ))}
            </>
          }
        />
      );
    }
    case "start": {
      const p = item.programme;
      return item.late ? (
        <Row
          icon={<PlayCircle />}
          tone="danger"
          title={<WithTitle text={q.heldQ} id={p.id} title={p.title} />}
          hint={fmt(q.heldHint, { from: formatTime(p.start), to: formatTime(p.officialEnd) })}
          actions={
            <>
              <QuickActionForm action={confirmProgrammeHeld}>
                <Hidden values={{ id: p.id }} />
                <button className={main} aria-label={`${q.held}: ${p.title}`}>
                  {q.held}
                </button>
              </QuickActionForm>
              <Link href={`/programmes/${p.id}`} className="inline-flex min-h-9 items-center px-1 text-sm font-semibold text-ink-soft underline-offset-2 hover:underline pointer-coarse:min-h-[44px]" aria-label={`${q.postpone}: ${p.title}`}>
                {q.postpone}
              </Link>
            </>
          }
        />
      ) : (
        <Row
          icon={<PlayCircle />}
          tone="warning"
          title={<WithTitle text={q.startedQ} id={p.id} title={p.title} />}
          hint={fmt(q.startedHint, { time: formatTime(p.start) })}
          actions={
            <QuickActionForm action={changeProgrammeStatus}>
              <Hidden values={{ id: p.id, to: "ONGOING" }} />
              <button className={main} aria-label={`${q.markOngoing}: ${p.title}`}>
                {q.markOngoing}
              </button>
            </QuickActionForm>
          }
        />
      );
    }
    case "pickup": {
      const k = item.pickup;
      const question = item.next === "CONFIRMED" ? q.confirmDriver : item.next === "DRIVER_ARRIVED" ? q.driverThere : q.pickedUpQ;
      const button = item.next === "CONFIRMED" ? q.driverConfirmed : item.next === "DRIVER_ARRIVED" ? q.driverArrived : q.pickedUp;
      return (
        <Row
          icon={<CarFront />}
          tone={item.overdue ? "danger" : "warning"}
          title={
            <>
              {question} ·{" "}
              <Link href={`/travel/${k.journeyId}`} className="hover:underline">
                {k.place}
              </Link>
            </>
          }
          hint={`${fmt(q.pickupAt, { time: formatTime(k.departAt) })} · ${k.driverName ?? q.noDriver}`}
          actions={
            <>
              {k.driverPhone && (
                <a href={`tel:${k.driverPhone.replace(/[^\d+]/g, "")}`} className={buttonClass("secondary", "sm")} aria-label={`${q.callDriver}: ${k.driverName ?? k.place}`}>
                  {q.callDriver}
                </a>
              )}
              <LockForm action={setPickupStatus}>
                <Hidden values={{ id: k.segmentId, status: item.next }} />
                <button className={main} aria-label={`${button}: ${k.place}`}>
                  {button}
                </button>
              </LockForm>
            </>
          }
        />
      );
    }
    case "tomorrow":
      return (
        <Row
          icon={<CalendarCheck />}
          tone="warning"
          title={item.changed ? q.tomorrowChanged : q.tomorrowOpen}
          hint={item.programmes === 0 ? undefined : item.programmes === 1 ? q.oneProgramme : fmt(q.programmes, { count: item.programmes })}
          actions={
            <Link href={`/calendar?view=day&date=${item.date}${exec ? `&exec=${exec}` : ""}`} className={main}>
              {q.open}
            </Link>
          }
        />
      );
    case "approvals":
      return <Row icon={<BellRing />} tone="warning" title={fmt(q.approvals, { count: item.count })} actions={<OpenLink href="/programmes/requests" q={q} />} />;
    case "invitations":
      return (
        <Row
          icon={<Mail />}
          tone={item.overdue > 0 ? "danger" : "warning"}
          title={fmt(q.invitations, { count: item.count })}
          hint={item.overdue > 0 ? fmt(q.invitationsLate, { count: item.overdue }) : undefined}
          actions={<OpenLink href="/invitations?view=open" q={q} />}
        />
      );
    case "conflicts":
      return <Row icon={<OctagonAlert />} tone="danger" title={fmt(q.conflicts, { count: item.count })} actions={<OpenLink href={`/calendar?view=day${exec ? `&exec=${exec}` : ""}`} q={q} />} />;
    case "overdueTasks":
      return <Row icon={<CheckSquare />} tone="info" title={fmt(q.tasks, { count: item.count })} actions={<OpenLink href="/tasks" q={q} />} />;
    case "documents":
      return <Row icon={<FileWarning />} tone="warning" title={fmt(q.documents, { count: item.count })} actions={<OpenLink href="/travel/fleet" q={q} />} />;
  }
}

/** Shown only when something needs doing (a calm page otherwise). */
export async function ActionQueue({ items, exec }: { items: QueueItem[]; /** The executive shown, so links open their day. */ exec?: string }) {
  if (items.length === 0) return null;
  const q = (await getDictionary()).queue;
  const day = `/calendar?view=day${exec ? `&exec=${exec}` : ""}`;
  // Three or more past programmes nobody marked: the latest keeps its buttons, the older ones become
  // one row that opens the day (not a wall of red buttons).
  const unmarked = items.filter((i) => i.kind === "start" && i.late);
  const older = unmarked.length >= 3 ? unmarked.slice(0, -1) : [];
  const folded = older.length > 0;
  const shown = items.filter((i) => !older.includes(i));
  return (
    <Card className="border-warning-600/30">
      <CardHeader title={q.title} icon={<BellRing />} />
      {/* Rows lay out by the card's own width (narrow right column on desktop, full width on tablets). */}
      <CardBody className="@container pt-0">
        <ul className="divide-y divide-line [&>li:first-child]:pt-1">
          {folded && (
            <Row
              icon={<PlayCircle />}
              tone="danger"
              title={fmt(q.unmarked, { count: older.length })}
              hint={q.unmarkedHint}
              actions={
                <Link href={day} className={buttonClass("secondary", "sm")}>
                  {q.open}
                </Link>
              }
            />
          )}
          {shown.map((item, i) => (
            <Item key={i} item={item} q={q} exec={exec} first={i === 0} />
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
