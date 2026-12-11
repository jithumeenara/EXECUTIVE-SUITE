import { describe, expect, it } from "vitest";
import { buildActionQueue, type QueuePickup, type QueueProgramme } from "@/lib/action-queue";

const at = (hhmm: string) => new Date(`2026-12-10T${hhmm}:00+05:30`);
const prog = (id: string, start: string, end: string, status: QueueProgramme["status"], expectedEnd?: string): QueueProgramme => ({
  id,
  title: id,
  start: at(start),
  officialEnd: at(end),
  expectedEnd: expectedEnd ? at(expectedEnd) : null,
  status,
});
const pickup = (id: string, depart: string, status: QueuePickup["status"]): QueuePickup => ({
  segmentId: id,
  journeyId: "j",
  place: "Hotel",
  departAt: at(depart),
  status,
  driverName: null,
  driverPhone: null,
});
const base = { pickups: [], criticalConflicts: 0, overdueTasks: 0, canManage: true };

describe("buildActionQueue", () => {
  it("asks whether an ongoing programme finished once its expected end has passed", () => {
    const q = buildActionQueue({ ...base, now: at("11:10"), programmes: [prog("a", "09:00", "11:00", "ONGOING")] });
    expect(q).toMatchObject([{ kind: "finish", programme: { id: "a" } }]);
    // Running over (+30) moves the question to the new expected end.
    expect(buildActionQueue({ ...base, now: at("11:10"), programmes: [prog("a", "09:00", "11:00", "ONGOING", "11:30")] })).toEqual([]);
  });

  it("asks whether a programme started once its start time has passed", () => {
    const q = buildActionQueue({
      ...base,
      now: at("13:05"),
      programmes: [prog("past", "09:00", "11:00", "CONFIRMED"), prog("now", "13:00", "14:00", "PLANNED"), prog("later", "15:00", "16:00", "PLANNED"), prog("off", "12:00", "13:00", "CANCELLED")],
    });
    expect(q.map((i) => i.kind === "start" && [i.programme.id, i.late])).toEqual([
      ["past", true],
      ["now", false],
    ]);
  });

  it("walks a pickup through confirm → driver arrived → picked up", () => {
    const run = (now: string, status: QueuePickup["status"]) => buildActionQueue({ ...base, now: at(now), programmes: [], pickups: [pickup("s", "12:00", status)] });
    expect(run("08:00", "PENDING")).toEqual([]); // more than 3 h ahead
    expect(run("09:30", "PENDING")).toMatchObject([{ kind: "pickup", next: "CONFIRMED", overdue: false }]);
    expect(run("11:50", "PENDING")).toMatchObject([{ kind: "pickup", next: "CONFIRMED", overdue: true }]);
    expect(run("11:30", "CONFIRMED")).toEqual([]);
    expect(run("11:46", "CONFIRMED")).toMatchObject([{ kind: "pickup", next: "DRIVER_ARRIVED", overdue: false }]);
    expect(run("12:01", "DRIVER_ARRIVED")).toMatchObject([{ kind: "pickup", next: "PICKED_UP" }]);
    expect(run("12:30", "PICKED_UP")).toEqual([]);
    expect(run("19:00", "PENDING")).toEqual([]); // stale
  });

  it("orders by time and adds conflict and overdue-task summaries", () => {
    const q = buildActionQueue({
      ...base,
      now: at("12:00"),
      programmes: [prog("b", "11:30", "13:00", "CONFIRMED"), prog("a", "09:00", "10:00", "ONGOING")],
      pickups: [pickup("s", "12:10", "CONFIRMED")],
      criticalConflicts: 2,
      overdueTasks: 3,
    });
    expect(q.map((i) => i.kind)).toEqual(["finish", "start", "pickup", "conflicts", "overdueTasks"]);
  });

  it("executives see only their own tasks (marking what happened is office work)", () => {
    const q = buildActionQueue({
      ...base,
      canManage: false,
      now: at("12:00"),
      programmes: [prog("a", "09:00", "10:00", "ONGOING")],
      pickups: [pickup("s", "12:05", "PENDING")],
      criticalConflicts: 1,
      overdueTasks: 1,
    });
    expect(q.map((i) => i.kind)).toEqual(["overdueTasks"]);
  });

  it("lists changes waiting for approval before conflicts, for office staff only", () => {
    const office = buildActionQueue({ ...base, now: at("12:00"), programmes: [], pendingApprovals: 2, criticalConflicts: 1 });
    expect(office).toEqual([{ kind: "approvals", count: 2 }, { kind: "conflicts", count: 1 }]);
    const executive = buildActionQueue({ ...base, canManage: false, now: at("12:00"), programmes: [], pendingApprovals: 2 });
    expect(executive).toEqual([]);
  });

  it("asks office staff about invitation replies that are due", () => {
    const office = buildActionQueue({ ...base, now: at("12:00"), programmes: [], invitationReplies: { due: 3, overdue: 1 } });
    expect(office).toEqual([{ kind: "invitations", count: 3, overdue: 1 }]);
    expect(buildActionQueue({ ...base, now: at("12:00"), programmes: [], invitationReplies: { due: 0, overdue: 0 } })).toEqual([]);
    expect(buildActionQueue({ ...base, canManage: false, now: at("12:00"), programmes: [], invitationReplies: { due: 3, overdue: 1 } })).toEqual([]);
  });
});
