import { describe, expect, it } from "vitest";
import { goesOnTo, leftForNext } from "@/lib/trip-rules";

const at = (hm: string) => new Date(`2026-12-27T${hm}:00+05:30`);
const next = { leave: at("10:30"), endsAt: at("12:00") };

describe("\"left from there\" is leaving for the next one (owner, 27 Dec 2026)", () => {
  it("a little before the time to leave, and after it", () => {
    expect(leftForNext(at("10:25"), next, at("10:26"))).toBe(true);
    expect(leftForNext(at("09:30"), next, at("10:26"))).toBe(true);
    expect(leftForNext(at("10:50"), next, at("10:51"))).toBe(true);
  });
  it("long before it they go somewhere else first", () => {
    expect(leftForNext(at("09:29"), next, at("09:30"))).toBe(false);
  });
  it("a longer lead of the question makes the window longer", () => {
    expect(leftForNext(at("09:10"), next, at("09:11"), 90)).toBe(true);
    expect(leftForNext(at("08:50"), next, at("08:51"), 90)).toBe(false);
  });
  it("not once the next one is over, nor with a time after it", () => {
    expect(leftForNext(at("10:25"), next, at("12:00"))).toBe(false);
    expect(leftForNext(at("12:05"), next, at("11:59"))).toBe(false);
  });
  const p = (id: string, start: string, end: string) => ({ id, start: at(start), officialEnd: at(end) });
  it("after a long sitting it is the one after it, not one inside it that is over", () => {
    const day = [p("sitting", "10:00", "18:00"), p("committee", "12:00", "13:00"), p("evening", "19:00", "20:00")];
    expect(goesOnTo(day, "sitting", at("18:00"))?.id).toBe("evening");
    expect(goesOnTo(day, "sitting", at("11:50"))?.id).toBe("committee");
    expect(goesOnTo(day, "evening", at("20:00"))).toBeNull();
  });
  it("out of a programme inside a sitting they go back to it, until they have left the sitting", () => {
    const inside = (sittingEnd: string, fixedEnd: boolean) => [{ ...p("sitting", "10:00", sittingEnd), fixedEnd }, p("committee", "16:30", "17:30"), p("evening", "19:00", "20:00")];
    expect(goesOnTo(inside("18:00", true), "committee", at("17:30"))).toBeNull();
    expect(goesOnTo(inside("16:20", true), "committee", at("17:30"))?.id).toBe("evening");
    // An assumed end says nothing: nobody goes back to that one.
    expect(goesOnTo(inside("18:00", false), "committee", at("17:30"))?.id).toBe("evening");
  });
  it("one that they missed by staying too long is passed over", () => {
    expect(goesOnTo([p("a", "10:00", "11:00"), p("b", "11:30", "12:30"), p("c", "13:00", "14:00")], "a", at("12:40"))?.id).toBe("c");
  });
});
