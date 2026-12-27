import { describe, expect, it } from "vitest";
import { carried, namesOfDay } from "@/lib/crew-rules";

describe("those going along go on through the day", () => {
  it("a later programme without a trip takes all of them; nobody to take makes no trip", () => {
    expect(carried(null, [], ["a"])).toEqual(["a"]);
    expect(carried(null, [], [])).toBeNull();
  });
  it("somebody who joins half-way goes on, somebody taken off goes, the others stay", () => {
    expect(carried(["a", "b"], ["a"], ["c"])).toEqual(["b", "c"]);
  });
  it("only what changed is carried: the rest of a later one is not reset", () => {
    expect(carried([], ["a"], ["a", "b"])).toEqual(["b"]);
    expect(carried([], ["a"], ["a"])).toBeNull();
    expect(carried(["a"], ["a"], ["a"])).toBeNull();
  });
  it("who is along today: every name once, a driver only as the driver", () => {
    expect(namesOfDay([{ driver: "Ravi", vehicle: "Innova", people: ["Anu", "Biju"] }, { driver: "Ravi", vehicle: null, people: ["Biju", "Ravi"] }])).toEqual({ people: ["Anu", "Biju"], drivers: ["Ravi"], vehicles: ["Innova"] });
  });
});
