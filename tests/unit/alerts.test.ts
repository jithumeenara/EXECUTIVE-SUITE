import { describe, expect, it } from "vitest";
import { ALERT_KEYS, AUDIENCES, recipientsFor } from "@/lib/alerts";

// The ten alerts and who gets them by default (REBUILD.md section 7).
describe("alert recipients", () => {
  it("has the alerts of the brief in their order, arrived and left from there, task done, the day's schedule and papers", () => {
    expect([...ALERT_KEYS]).toEqual(["fileStuck", "fileStill", "lastDate", "fundUsed", "yearEnd", "workDone", "weekly", "onTheWay", "leftYet", "arrivedYet", "overYet", "taskDone", "daySheet", "paperEnds", "runningLate", "journey", "journeyNow", "landedYet"]);
  });

  it("has four switches", () => {
    expect([...AUDIENCES]).toEqual(["executive", "pa", "along", "driver"]);
  });

  it("sends to the executive and the PA by default", () => {
    for (const k of ["fileStuck", "fileStill", "fundUsed", "yearEnd", "workDone", "weekly", "onTheWay", "taskDone"] as const) {
      expect(recipientsFor(k)).toEqual({ executive: true, pa: true, along: false, driver: false });
    }
  });

  it("sends the last-date alert to the PA only by default", () => {
    expect(recipientsFor("lastDate")).toEqual({ executive: false, pa: true, along: false, driver: false });
  });

  it("sends 'Left yet?', 'Arrived?' and 'Left from there?' to all four by default", () => {
    for (const k of ["leftYet", "arrivedYet", "overYet"] as const) expect(recipientsFor(k)).toEqual({ executive: true, pa: true, along: true, driver: true });
  });

  it("uses what the Global Admin saved over the default", () => {
    expect(recipientsFor("lastDate", { executive: true, pa: false, along: false, driver: true })).toEqual({ executive: true, pa: false, along: false, driver: true });
  });
});
