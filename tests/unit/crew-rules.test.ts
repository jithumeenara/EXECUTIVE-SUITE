import { describe, expect, it } from "vitest";
import { carried, leavesCar, namesOfDay, withoutCar, type Crew } from "@/lib/crew-rules";

const crew = (driverId: string | null, vehicleId: string | null, ...people: string[]): Crew => ({ driverId, vehicleId, people });
const none = crew(null, null);

describe("the crew goes on through the day", () => {
  it("a later programme without a trip takes everything; nothing to take makes no trip", () => {
    expect(carried(null, none, crew("d1", "v1", "a"))).toEqual(crew("d1", "v1", "a"));
    expect(carried(null, none, none)).toBeNull();
  });
  it("what was the same follows a change", () => {
    expect(carried(crew("d1", "v1", "a"), crew("d1", "v1", "a"), crew("d2", "v1", "a"))).toEqual(crew("d2", "v1", "a"));
  });
  it("a driver or vehicle chosen for that programme alone stays", () => {
    expect(carried(crew("d9", "v1"), crew("d1", "v1"), crew("d2", "v2"))).toEqual(crew("d9", "v2"));
    expect(carried(crew("d9", "v9"), crew("d1", "v1"), crew("d2", "v2"))).toBeNull();
  });
  it("somebody who joins half-way goes on, somebody taken off goes, the others stay", () => {
    expect(carried(crew("d1", null, "a", "b"), crew("d1", null, "a"), crew("d1", null, "c"))).toEqual(crew("d1", null, "b", "c"));
  });
  it("only what changed is carried: the rest of a later one is not reset", () => {
    expect(carried(none, crew("d1", "v1", "a"), crew("d1", "v1", "a", "b"))).toEqual(crew(null, null, "b"));
    expect(carried(none, crew("d1", "v1", "a"), crew("d1", "v1", "a"))).toBeNull();
  });
  it("past a flight or a train the people go on, the driver and the vehicle do not", () => {
    expect(leavesCar([{ mode: "car" }, { mode: "train" }])).toBe(true);
    expect(leavesCar([{ mode: "car" }, { mode: "bus" }])).toBe(false);
    const was = withoutCar(crew("d1", "v1", "a"));
    const now = withoutCar(crew("d2", "v2", "b"));
    expect(carried(null, was, now)).toEqual(crew(null, null, "b"));
    expect(carried(crew("d1", "v1", "a"), was, now)).toEqual(crew("d1", "v1", "b"));
  });
  it("who is along today: every name once, a driver only as the driver", () => {
    expect(namesOfDay([{ driver: "Ravi", vehicle: "Innova", people: ["Anu", "Biju"] }, { driver: "Ravi", vehicle: null, people: ["Biju", "Ravi"] }])).toEqual({ people: ["Anu", "Biju"], drivers: ["Ravi"], vehicles: ["Innova"] });
  });
  it("the driver is never also going along", () => {
    expect(carried(crew("d1", null, "a"), crew("d1", null, "a"), crew("a", null))).toEqual(crew("a", null));
  });
});
