import { describe, expect, it } from "vitest";
import { canFillDay, peopleKey, personKey, readPeople, readPersonKey } from "@/lib/day-people";

const ID = "0197b1d2-1111-7222-8333-444455556666";

describe("who goes along on a day", () => {
  it("a person is an account or a staff row, never both and nothing else", () => {
    expect(personKey({ userId: "abc", driverId: null })).toBe("u:abc");
    expect(personKey({ userId: null, driverId: ID })).toBe(`d:${ID}`);
    expect(readPersonKey(`d:${ID}`)).toEqual({ driverId: ID, userId: null });
    expect(readPersonKey("u:abc_D-9")).toEqual({ userId: "abc_D-9", driverId: null });
    for (const bad of ["", "abc", "d:abc", "u:", "u:a b", "u:a'--", `d:${ID}x`, `x:${ID}`]) expect(readPersonKey(bad), bad).toBeNull();
  });

  it("times are IST on that day; empty means the whole day", () => {
    const read = readPeople("2026-12-17", [
      { key: "u:a", from: "", until: "" },
      { key: "u:b", from: "14:00", until: "" },
      { key: "u:c", from: "09:30", until: "12:00" },
    ]);
    expect(read).toEqual({
      people: [
        { key: "u:a", from: null, until: null },
        { key: "u:b", from: new Date("2026-12-17T08:30:00Z"), until: null },
        { key: "u:c", from: new Date("2026-12-17T04:00:00Z"), until: new Date("2026-12-17T06:30:00Z") },
      ],
    });
  });

  it("an end that is not after the start, or no time at all, is refused with the person's name", () => {
    for (const [from, until] of [["12:00", "12:00"], ["12:00", "09:00"], ["25:00", ""], ["", "noon"]]) expect(readPeople("2026-12-17", [{ key: "u:a", from, until }])).toEqual({ wrong: "u:a" });
  });

  it("until 00:00 is the end of that day, not its start", () => {
    const until = new Date("2026-12-17T18:30:00Z");
    expect(readPeople("2026-12-17", [{ key: "u:a", from: "20:00", until: "00:00" }])).toEqual({ people: [{ key: "u:a", from: new Date("2026-12-17T14:30:00Z"), until }] });
    expect(readPeople("2026-12-17", [{ key: "u:a", from: "", until: "00:00" }])).toEqual({ people: [{ key: "u:a", from: null, until }] });
  });

  it("a day can be filled in up to a year back and a year ahead", () => {
    expect(["2025-12-16", "2026-12-16", "2027-12-17"].map((d) => canFillDay(d, "2026-12-16"))).toEqual([true, true, true]);
    expect(["2025-12-14", "2027-12-18", "", "2026-13-01", " 2026-12-16"].map((d) => canFillDay(d, "2026-12-16"))).toEqual([false, false, false, false, false]);
  });

  it("the same list in another order is the same; another time is not", () => {
    const a = { key: "u:a", from: null, until: null };
    const b = { key: "u:b", from: new Date("2026-12-17T08:30:00Z"), until: null };
    expect(peopleKey([a, b])).toBe(peopleKey([b, a]));
    expect(peopleKey([a, b])).not.toBe(peopleKey([a, { ...b, from: null, until: b.from }]));
    expect(peopleKey([])).toBe("");
  });
});
