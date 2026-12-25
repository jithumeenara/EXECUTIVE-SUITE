import { describe, expect, it } from "vitest";
import { analyseDay, gapKey, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { clashesOf } from "@/lib/day-clash";
import type { TravelEstimate } from "@/lib/travel-estimate";

const at = (hm: string) => new Date(`2027-03-04T${hm}:00+05:30`);
const p = (id: string, from: string, to: string): PlanProgramme => ({ id, title: id, start: at(from), officialEnd: at(to), expectedEnd: null, venueId: id, venueName: id, status: "PLANNED" });
const road = (minutes: number) => ({ minutes, source: "road", detail: "" }) as unknown as TravelEstimate;
const day = (ps: PlanProgramme[], est: Record<string, TravelEstimate> = {}, js: PlanJourney[] = []) => clashesOf(analyseDay(ps, js, 15, est));

describe("the red mark between two programmes", () => {
  it("says how late, and the last moment to leave", () => {
    const c = day([p("a", "10:00", "11:00"), p("b", "11:30", "12:30")], { [gapKey("a", "b")]: road(45) }).get("b")!;
    expect(c.late).toBe(15);
    expect(c.leaveAt).toEqual(at("10:45"));
    expect(c.until).toEqual(at("11:00"));
  });
  it("counts the travel on top when they overlap", () => {
    const c = day([p("a", "10:00", "12:00"), p("b", "11:30", "12:30")], { [gapKey("a", "b")]: road(20) }).get("b")!;
    expect(c.late).toBe(50);
    expect(c.leaveAt).toEqual(at("11:10"));
  });
  it("gives no time to leave when the first has not even begun by then", () => {
    const c = day([p("a", "10:00", "11:00"), p("b", "10:30", "11:30")], { [gapKey("a", "b")]: road(60) }).get("b")!;
    expect(c.leaveAt).toBeNull();
    expect(c.late).toBe(90);
  });
  it("is not there when the time is only short, not known, or enough", () => {
    expect(day([p("a", "10:00", "11:00"), p("b", "11:30", "12:30")], { [gapKey("a", "b")]: road(20) }).size).toBe(0);
    expect(day([p("a", "10:00", "11:00"), p("b", "11:30", "12:30")]).size).toBe(0);
    expect(day([p("a", "10:00", "11:00"), p("b", "15:30", "16:30")], { [gapKey("a", "b")]: road(20) }).size).toBe(0);
  });
  it("a flight that comes in late says when, not when to leave", () => {
    const j: PlanJourney = { id: "j", fromProgrammeId: "a", toProgrammeId: "b", departAt: at("11:10"), arriveAt: at("14:20"), travelMinutes: 190 };
    const c = day([p("a", "10:00", "11:00"), p("b", "14:00", "15:00")], {}, [j]).get("b")!;
    expect(c.late).toBe(20);
    expect(c.arrives).toEqual(at("14:20"));
    expect(c.leaveAt).toBeNull();
  });
  it("a long one still going on marks a later one too", () => {
    const c = day([p("a", "09:00", "15:00"), p("b", "10:00", "11:00"), p("c", "13:00", "14:00")]);
    expect(c.get("b")!.fromId).toBe("a");
    expect(c.get("c")).toMatchObject({ fromId: "a", late: 120 });
  });
  it("cancelled ones do not count", () => {
    expect(day([{ ...p("a", "10:00", "12:00"), status: "CANCELLED" }, p("b", "11:30", "12:30")]).size).toBe(0);
  });
});
