// "Needs attention" queue for the dashboard: the questions a PA would otherwise have to chase.
// Pure function (no database): it only reads the day and suggests; people decide.
// It never changes official programme times.
import { effectiveEnd, type PlanStatus } from "./conflicts";
import type { ConfirmState } from "./day-confirm";

export interface QueueProgramme {
  id: string;
  title: string;
  start: Date;
  officialEnd: Date;
  expectedEnd: Date | null;
  status: PlanStatus;
}

export type QueuePickupStatus = "NOT_NEEDED" | "PENDING" | "CONFIRMED" | "DRIVER_ARRIVED" | "PICKED_UP";

export interface QueuePickup {
  segmentId: string;
  journeyId: string;
  place: string;
  departAt: Date;
  status: QueuePickupStatus;
  driverName: string | null;
  driverPhone: string | null;
}

export type QueueItem =
  /** Ongoing, but its (expected) end has passed: did it finish, or is it running over? */
  | { kind: "finish"; at: Date; programme: QueueProgramme; endedAt: Date }
  /** Start time has passed but nobody marked it ongoing. `late`: its end has passed too. */
  | { kind: "start"; at: Date; programme: QueueProgramme; late: boolean }
  /** Pickup that needs the next step: confirm driver, driver arrived, picked up. */
  | { kind: "pickup"; at: Date; pickup: QueuePickup; next: "CONFIRMED" | "DRIVER_ARRIVED" | "PICKED_UP"; overdue: boolean }
  /** Tomorrow has not been looked through and confirmed, or changed after that. */
  | { kind: "tomorrow"; date: string; programmes: number; changed: boolean }
  /** Schedule changes waiting for this user's approval. */
  | { kind: "approvals"; count: number }
  /** Invitations whose reply to the organisers is due within a few days, or overdue. */
  | { kind: "invitations"; count: number; overdue: number }
  | { kind: "conflicts"; count: number }
  | { kind: "overdueTasks"; count: number }
  /** Driver licences and vehicle papers ending within 30 days, or already ended. */
  | { kind: "documents"; count: number };

/** Confirm a pending driver up to this long before pickup. */
export const PICKUP_CONFIRM_WINDOW_MIN = 180;
/** Expect the driver to arrive this long before pickup. */
export const DRIVER_EARLY_MIN = 15;
/** Ignore pickups older than this (the day has moved on). */
const STALE_PICKUP_MIN = 6 * 60;

const NOT_STARTED: PlanStatus[] = ["PLANNED", "CONFIRMED", "EN_ROUTE"];
const minutes = (n: number) => n * 60_000;

export function buildActionQueue(input: {
  programmes: QueueProgramme[];
  pickups: QueuePickup[];
  criticalConflicts: number;
  overdueTasks: number;
  /** Pending change requests this user may decide. */
  pendingApprovals?: number;
  /** Invitations whose reply is due soon (and how many are overdue). */
  invitationReplies?: { due: number; overdue: number };
  /** Driver and vehicle documents to renew (office staff only). */
  documents?: number;
  /** In the afternoon and evening, when there is something tomorrow. */
  tomorrow?: { state: ConfirmState; date: string; programmes: number } | null;
  now: Date;
  /** Pickups and conflicts are for PAs and administrators; executives see their own programme questions. */
  canManage: boolean;
}): QueueItem[] {
  const { now } = input;
  const timed: Extract<QueueItem, { at: Date }>[] = [];

  // Marking what happened is office work; the executive's Today stays free of it.
  for (const p of input.canManage ? input.programmes : []) {
    const end = effectiveEnd(p);
    if (p.status === "ONGOING" && end <= now) timed.push({ kind: "finish", at: end, programme: p, endedAt: end });
    else if (NOT_STARTED.includes(p.status) && p.start <= now) timed.push({ kind: "start", at: p.start, programme: p, late: end <= now });
  }

  if (input.canManage) {
    for (const k of input.pickups) {
      if (k.departAt.getTime() < now.getTime() - minutes(STALE_PICKUP_MIN)) continue;
      const untilPickup = (k.departAt.getTime() - now.getTime()) / 60_000;
      if (k.status === "PENDING" && untilPickup <= PICKUP_CONFIRM_WINDOW_MIN)
        timed.push({ kind: "pickup", at: k.departAt, pickup: k, next: "CONFIRMED", overdue: untilPickup <= DRIVER_EARLY_MIN });
      else if (k.status === "CONFIRMED" && untilPickup <= DRIVER_EARLY_MIN)
        timed.push({ kind: "pickup", at: k.departAt, pickup: k, next: "DRIVER_ARRIVED", overdue: untilPickup <= 0 });
      else if (k.status === "DRIVER_ARRIVED" && untilPickup <= 0) timed.push({ kind: "pickup", at: k.departAt, pickup: k, next: "PICKED_UP", overdue: untilPickup <= -DRIVER_EARLY_MIN });
    }
  }

  const items: QueueItem[] = timed.sort((a, b) => a.at.getTime() - b.at.getTime());
  if (input.canManage && input.tomorrow && input.tomorrow.state !== "confirmed") items.push({ kind: "tomorrow", date: input.tomorrow.date, programmes: input.tomorrow.programmes, changed: input.tomorrow.state === "changed" });
  if (input.canManage && (input.pendingApprovals ?? 0) > 0) items.push({ kind: "approvals", count: input.pendingApprovals! });
  if (input.canManage && (input.invitationReplies?.due ?? 0) > 0) items.push({ kind: "invitations", count: input.invitationReplies!.due, overdue: input.invitationReplies!.overdue });
  if (input.canManage && input.criticalConflicts > 0) items.push({ kind: "conflicts", count: input.criticalConflicts });
  if (input.overdueTasks > 0) items.push({ kind: "overdueTasks", count: input.overdueTasks });
  if (input.canManage && (input.documents ?? 0) > 0) items.push({ kind: "documents", count: input.documents! });
  return items;
}
