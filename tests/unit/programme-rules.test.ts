import { describe, expect, it } from "vitest";
import { assumedEnd, checkProgramme, dueAt, markAs, onSchedule, planStatus, postponeTo, shownStatus } from "@/lib/programme-rules";
import { parseISTDateTime } from "@/lib/time";

const at = (s: string) => parseISTDateTime(s)!;
const p = (over: Partial<{ status: string; startsAt: Date; endsAt: Date; invitation: string | null; overAt: Date | null; trip: { arrivedAt: Date | null } | null }> = {}) => ({
  status: "planned",
  startsAt: at("2026-12-24T18:00"),
  endsAt: at("2026-12-24T19:00"),
  invitation: null,
  ...over,
});

describe("shownStatus (REBUILD.md 10)", () => {
  it("upcoming, on now from its time until the end, then 'mark it' until somebody marks it", () => {
    expect(shownStatus(p(), at("2026-12-24T17:59"))).toBe("next");
    expect(shownStatus(p(), at("2026-12-24T18:00"))).toBe("now");
    expect(shownStatus(p(), at("2026-12-24T18:59"))).toBe("now");
    expect(shownStatus(p(), at("2026-12-24T19:00"))).toBe("ask");
  });
  it("there early it is on now; left from there it is over", () => {
    expect(shownStatus(p({ trip: { arrivedAt: at("2026-12-24T17:40") } }), at("2026-12-24T17:45"))).toBe("now");
    expect(shownStatus(p({ overAt: at("2026-12-24T18:20") }), at("2026-12-24T18:30"))).toBe("ask");
    expect(shownStatus(p({ overAt: at("2026-12-24T18:20") }), at("2026-12-24T18:10"))).toBe("now");
  });
  it("attended is green, not attended and cancelled are red, postponed is violet", () => {
    expect(shownStatus(p({ status: "attended" }), at("2026-12-24T10:00"))).toBe("done");
    expect(shownStatus(p({ status: "missed" }), at("2026-12-25T10:00"))).toBe("no");
    expect(shownStatus(p({ status: "cancelled" }), at("2026-12-20T10:00"))).toBe("no");
    expect(shownStatus(p({ status: "postponed" }), at("2026-12-20T10:00"))).toBe("put");
  });
});

describe("onSchedule", () => {
  it("leaves out invitations that are open or declined", () => {
    expect(onSchedule(p())).toBe(true);
    expect(onSchedule(p({ invitation: "accepted" }))).toBe(true);
    expect(onSchedule(p({ invitation: "open" }))).toBe(false);
    expect(onSchedule(p({ invitation: "declined" }))).toBe(false);
  });
  it("gives the clash check only what still happens", () => {
    expect(planStatus("planned")).toBe("PLANNED");
    expect(planStatus("attended")).toBe("COMPLETED");
    expect(planStatus("missed")).toBe("CANCELLED");
    expect(planStatus("postponed")).toBe("POSTPONED");
  });
});

const form = { kind: "official", title: " Temple festival ", date: "2026-12-24", start: "18:00", reach: "", place: " Sasthamcotta ", contactName: "Convener", contactPhone: "0474 555 0126", description: "" };

describe("checkProgramme (REBUILD.md 11)", () => {
  it("takes a good form: only kind, name, date and times are needed", () => {
    const r = checkProgramme(form);
    expect(r).toMatchObject({ ok: true, value: { kind: "official", title: "Temple festival", place: "Sasthamcotta", contactPhone: "0474 555 0126", description: null } });
    if (r.ok) {
      expect(r.value.startsAt.toISOString()).toBe("2026-12-24T12:30:00.000Z");
      expect(r.value.endsAt.toISOString()).toBe("2026-12-24T13:30:00.000Z");
    }
    expect(checkProgramme({ ...form, place: "", contactName: "", contactPhone: "" })).toMatchObject({ ok: true, value: { place: null, contactName: null, contactPhone: null } });
  });
  it("wants a name, a known kind, a real date and a start", () => {
    expect(checkProgramme({ ...form, title: "  " })).toEqual({ ok: false, say: "titleMissing", fields: ["title"] });
    expect(checkProgramme({ ...form, kind: "party" })).toEqual({ ok: false, say: "invalid", fields: ["kind"] });
    expect(checkProgramme({ ...form, date: "2026-02-30" })).toEqual({ ok: false, say: "dateMissing", fields: ["date"] });
    expect(checkProgramme({ ...form, start: "25:00" })).toEqual({ ok: false, say: "timeMissing", fields: ["start"] });
  });
  it("says everything left empty at once", () => {
    expect(checkProgramme({ ...form, title: "", date: "", start: "" })).toEqual({ ok: false, say: "fillThese", fields: ["title", "date", "start"] });
    expect(checkProgramme({ ...form, title: " ", start: "" })).toEqual({ ok: false, say: "fillThese", fields: ["title", "start"] });
  });
  it("no end is asked; the time to be there is taken before or after the official start (DECISIONS 23)", () => {
    const early = checkProgramme({ ...form, reach: "17:30" });
    const late = checkProgramme({ ...form, reach: "18:45" });
    if (!early.ok || !late.ok) throw new Error("refused");
    expect(early.value.reachAt!.toISOString()).toBe("2026-12-24T12:00:00.000Z");
    expect(early.value.endsAt.toISOString()).toBe("2026-12-24T13:30:00.000Z");
    // Counted from when they are there.
    expect(late.value.endsAt.toISOString()).toBe("2026-12-24T14:15:00.000Z");
    expect(dueAt(late.value)).toEqual(late.value.reachAt);
    // The same as the start, or empty: just the start.
    for (const reach of ["18:00", "", undefined]) {
      const r = checkProgramme({ ...form, reach });
      if (!r.ok) throw new Error("refused");
      expect(r.value).toMatchObject({ reach: null, reachAt: null });
      expect(dueAt(r.value)).toEqual(r.value.startsAt);
    }
    expect(checkProgramme({ ...form, reach: "25:00" })).toEqual({ ok: false, say: "timeMissing", fields: ["reach"] });
    expect(checkProgramme({ ...form, reach: "06:30" })).toEqual({ ok: false, say: "reachFar", fields: ["reach"] });
  });
  it("a late programme is not counted into the next day", () => {
    expect(assumedEnd(at("2026-12-24T23:30"), null)).toEqual(at("2026-12-25T00:00"));
    expect(assumedEnd(at("2026-12-24T23:59"), null)).toEqual(at("2026-12-25T00:00"));
  });
  it("checks the phone number but keeps how it was typed", () => {
    expect(checkProgramme({ ...form, contactPhone: "call me" })).toEqual({ ok: false, say: "phoneInvalid", fields: ["contactPhone"] });
    expect(checkProgramme({ ...form, contactPhone: "123" })).toEqual({ ok: false, say: "phoneInvalid", fields: ["contactPhone"] });
    expect(checkProgramme({ ...form, contactPhone: "+91 98470 12345" })).toMatchObject({ ok: true, value: { contactPhone: "+91 98470 12345" } });
  });
  it("cuts very long text and is not fooled by something that is not text", () => {
    const r = checkProgramme({ ...form, title: "x".repeat(500), description: "y".repeat(5000) });
    if (!r.ok) throw new Error("refused");
    expect(r.value.title.length).toBe(200);
    expect(r.value.description!.length).toBe(2000);
    expect(checkProgramme({ ...form, title: 5 as never })).toMatchObject({ ok: false, say: "titleMissing" });
  });
});

describe("markAs", () => {
  it("attended only once it has started", () => {
    expect(markAs("attended", p(), at("2026-12-24T17:59"))).toEqual({ ok: false, say: "notStarted" });
    expect(markAs("attended", p(), at("2026-12-24T18:00"))).toEqual({ ok: true, status: "attended" });
  });
  it("not attended before the start is a cancellation", () => {
    expect(markAs("missed", p(), at("2026-12-24T10:00"))).toEqual({ ok: true, status: "cancelled" });
    expect(markAs("missed", p(), at("2026-12-24T20:00"))).toEqual({ ok: true, status: "missed" });
  });
  it("tapping the chosen answer again puts it back", () => {
    expect(markAs("planned", p({ status: "attended" }), at("2026-12-24T20:00"))).toEqual({ ok: true, status: "planned" });
  });
  it("a postponed programme is changed on its new day, not here", () => {
    expect(markAs("attended", p({ status: "postponed" }), at("2026-12-24T20:00"))).toEqual({ ok: false, say: "postponedAlready" });
  });
});

describe("postponeTo", () => {
  it("keeps the clock times on the new day", () => {
    const r = postponeTo(p(), "2026-12-29");
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.startsAt.toISOString()).toBe("2026-12-29T12:30:00.000Z");
      expect(r.endsAt.toISOString()).toBe("2026-12-29T13:30:00.000Z");
    }
  });
  it("wants another real day, and a programme still planned", () => {
    expect(postponeTo(p(), "2026-12-24")).toEqual({ ok: false, say: "sameDay" });
    expect(postponeTo(p(), "")).toEqual({ ok: false, say: "dateMissing" });
    expect(postponeTo(p({ status: "attended" }), "2026-12-29")).toEqual({ ok: false, say: "invalid" });
  });
});
