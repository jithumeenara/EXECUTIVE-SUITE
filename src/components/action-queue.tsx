// Dashboard "Needs attention" card. Each button posts to an existing, authorised Server Action;
// nothing changes official programme times.
import Link from "next/link";
import { BellRing, CarFront, CheckSquare, CircleCheck, Clock, Mail, OctagonAlert, PlayCircle } from "lucide-react";
import { Card, CardBody, CardHeader, buttonClass } from "@/components/ui";
import { QuickActionForm } from "@/components/form";
import type { QueueItem } from "@/lib/action-queue";
import { formatTime } from "@/lib/time";
import { changeProgrammeStatus, confirmProgrammeHeld, extendProgramme } from "@/app/(app)/programmes/actions";
import { setPickupStatus } from "@/app/(app)/travel/actions";

const NEXT_LABEL = { CONFIRMED: "Driver confirmed", DRIVER_ARRIVED: "Driver arrived", PICKED_UP: "Picked up" } as const;

function Hidden({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
}

function Row({ icon, tone, children, actions }: { icon: React.ReactNode; tone: "danger" | "warning" | "info"; children: React.ReactNode; actions?: React.ReactNode }) {
  const color = tone === "danger" ? "bg-brand-50 text-brand-700" : tone === "warning" ? "bg-warning-50 text-warning-600" : "bg-info-50 text-info-600";
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`grid size-9 shrink-0 place-items-center rounded-lg [&>svg]:size-[18px] ${color}`} aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 text-sm">{children}</div>
      </div>
      {actions && <div className="flex flex-wrap gap-2 sm:justify-end">{actions}</div>}
    </li>
  );
}

function Item({ item }: { item: QueueItem }) {
  switch (item.kind) {
    case "finish": {
      const p = item.programme;
      return (
        <Row
          icon={<Clock />}
          tone="warning"
          actions={
            <>
              <QuickActionForm action={changeProgrammeStatus}>
                <Hidden values={{ id: p.id, to: "COMPLETED" }} />
                <button className={buttonClass("primary")}>Completed</button>
              </QuickActionForm>
              {[15, 30].map((m) => (
                <QuickActionForm key={m} action={extendProgramme}>
                  <Hidden values={{ id: p.id, minutes: String(m) }} />
                  <button className={buttonClass("secondary")} aria-label={`Running over: add ${m} minutes to ${p.title}`}>
                    +{m} min
                  </button>
                </QuickActionForm>
              ))}
            </>
          }
        >
          <p className="font-semibold">
            Did{" "}
            <Link href={`/programmes/${p.id}`} className="hover:underline">
              {p.title}
            </Link>{" "}
            finish?
          </p>
          <p className="text-muted">Expected to end at {formatTime(item.endedAt)}. Mark it completed, or record that it is running over.</p>
        </Row>
      );
    }
    case "start": {
      const p = item.programme;
      return (
        <Row
          icon={<PlayCircle />}
          tone={item.late ? "danger" : "warning"}
          actions={
            item.late ? (
              <>
                <QuickActionForm action={confirmProgrammeHeld}>
                  <Hidden values={{ id: p.id }} />
                  <button className={buttonClass("primary")}>Yes, it took place</button>
                </QuickActionForm>
                <Link href={`/programmes/${p.id}`} className={buttonClass("secondary")} aria-label={`Open ${p.title} to postpone or cancel`}>
                  Postpone / cancel
                </Link>
              </>
            ) : (
              <QuickActionForm action={changeProgrammeStatus}>
                <Hidden values={{ id: p.id, to: "ONGOING" }} />
                <button className={buttonClass("primary")}>Mark ongoing</button>
              </QuickActionForm>
            )
          }
        >
          <p className="font-semibold">
            {item.late ? "Did " : "Has "}
            <Link href={`/programmes/${p.id}`} className="hover:underline">
              {p.title}
            </Link>
            {item.late ? " take place?" : " started?"}
          </p>
          <p className="text-muted">
            {item.late ? `It was due ${formatTime(p.start)}–${formatTime(p.officialEnd)} and is still marked ${p.status === "EN_ROUTE" ? "en route" : p.status.toLowerCase()}.` : `It was due to start at ${formatTime(p.start)}.`}
          </p>
        </Row>
      );
    }
    case "pickup": {
      const k = item.pickup;
      return (
        <Row
          icon={<CarFront />}
          tone={item.overdue ? "danger" : "warning"}
          actions={
            <>
              {k.driverPhone && (
                <a href={`tel:${k.driverPhone.replace(/[^\d+]/g, "")}`} className={buttonClass("secondary")}>
                  Call driver
                </a>
              )}
              <form action={setPickupStatus}>
                <Hidden values={{ id: k.segmentId, status: item.next }} />
                <button className={buttonClass("primary")}>{NEXT_LABEL[item.next]}</button>
              </form>
            </>
          }
        >
          <p className="font-semibold">
            {item.next === "CONFIRMED" ? "Confirm the driver" : item.next === "DRIVER_ARRIVED" ? "Is the driver there?" : "Picked up?"} ·{" "}
            <Link href={`/travel/${k.journeyId}`} className="hover:underline">
              {k.place}
            </Link>
          </p>
          <p className="text-muted">
            Pickup at {formatTime(k.departAt)}
            {k.driverName ? ` · ${k.driverName}` : " · no driver entered yet"}
          </p>
        </Row>
      );
    }
    case "approvals":
      return (
        <Row icon={<BellRing />} tone="warning" actions={<Link href="/programmes/requests" className={buttonClass("secondary")}>Review</Link>}>
          <p className="font-semibold">{item.count === 1 ? "1 schedule change waits for your approval" : `${item.count} schedule changes wait for your approval`}</p>
          <p className="text-muted">Nothing changes on the programme until you approve.</p>
        </Row>
      );
    case "invitations":
      return (
        <Row icon={<Mail />} tone={item.overdue > 0 ? "danger" : "warning"} actions={<Link href="/invitations?view=open" className={buttonClass("secondary")}>Open register</Link>}>
          <p className="font-semibold">{item.count === 1 ? "1 invitation needs a reply soon" : `${item.count} invitations need a reply soon`}</p>
          <p className="text-muted">{item.overdue > 0 ? `${item.overdue} past the reply-by date.` : "Decide and send the acceptance or regret."}</p>
        </Row>
      );
    case "conflicts":
      return (
        <Row icon={<OctagonAlert />} tone="danger" actions={<Link href="/travel" className={buttonClass("secondary")}>Review</Link>}>
          <p className="font-semibold">{item.count === 1 ? "1 travel conflict today" : `${item.count} travel conflicts today`}</p>
          <p className="text-muted">The executive cannot reach a programme on time as planned.</p>
        </Row>
      );
    case "overdueTasks":
      return (
        <Row icon={<CheckSquare />} tone="info" actions={<Link href="/tasks" className={buttonClass("secondary")}>Open tasks</Link>}>
          <p className="font-semibold">{item.count === 1 ? "1 task is overdue" : `${item.count} tasks are overdue`}</p>
        </Row>
      );
  }
}

export function ActionQueue({ items }: { items: QueueItem[] }) {
  return (
    <Card className={items.length ? "border-warning-600/30" : undefined}>
      <CardHeader title="Needs attention" icon={items.length ? <BellRing /> : <CircleCheck />} />
      <CardBody>
        {items.length === 0 ? (
          <p className="text-sm text-muted">Nothing to follow up right now.</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item, i) => (
              <Item key={i} item={item} />
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
