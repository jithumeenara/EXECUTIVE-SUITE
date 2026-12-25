import { describe, expect, it } from "vitest";
import { carried, type Crew } from "@/lib/crew-rules";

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
  it("the driver is never also going along", () => {
    expect(carried(crew("d1", null, "a"), crew("d1", null, "a"), crew("a", null))).toEqual(crew("a", null));
  });
});
