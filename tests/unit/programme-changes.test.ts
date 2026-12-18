import { describe, expect, it } from "vitest";
import { fieldChanges, readChanges } from "@/lib/programme-changes";

const base = {
  title: "Inauguration",
  officialStart: new Date("2026-12-17T04:30:00Z"),
  officialEnd: new Date("2026-12-17T05:30:00Z"),
  venue: "Town hall",
  executive: "Jithu",
  description: "Old words",
  notes: null,
};

describe("programme changes for the history", () => {
  it("lists only what changed, with the old and the new value", () => {
    const after = { ...base, title: "Opening", officialEnd: new Date("2026-12-17T06:00:00Z"), venue: null };
    expect(fieldChanges(base, after)).toEqual([
      { field: "title", before: "Inauguration", after: "Opening" },
      { field: "officialEnd", before: "2026-12-17T05:30:00.000Z", after: "2026-12-17T06:00:00.000Z" },
      { field: "venue", before: "Town hall", after: null },
    ]);
  });

  it("description and notes say only that they changed: their words stay out of the audit log", () => {
    const out = fieldChanges(base, { ...base, description: "New words with 9876543210", notes: "x" });
    expect(out).toEqual([
      { field: "description", before: null, after: null },
      { field: "notes", before: null, after: null },
    ]);
    expect(JSON.stringify(out)).not.toContain("9876543210");
  });

  it("nothing changed: nothing listed; long titles are cut", () => {
    expect(fieldChanges(base, { ...base })).toEqual([]);
    expect(fieldChanges(base, { ...base, title: "t".repeat(400) })[0].after).toHaveLength(200);
  });

  it("reads back only well-formed entries from stored audit data", () => {
    expect(readChanges({ changes: [{ field: "title", before: "a", after: "b" }, { field: "hack", before: 1 }, "x"] })).toEqual([{ field: "title", before: "a", after: "b" }]);
    expect(readChanges(null)).toEqual([]);
    expect(readChanges({ changes: "no" })).toEqual([]);
  });
});
