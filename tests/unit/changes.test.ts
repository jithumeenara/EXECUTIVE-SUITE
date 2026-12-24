import { describe, expect, it } from "vitest";
import { changes } from "@/lib/changes";

describe("changes", () => {
  it("keeps only the fields that changed", () => {
    const r = changes({ name: "A", post: "MLA", seat: "X" }, { name: "A", post: "LS", seat: "Y" });
    expect(r.changed).toEqual(["post", "seat"]);
    expect(r.before).toEqual({ post: "MLA", seat: "X" });
    expect(r.after).toEqual({ post: "LS", seat: "Y" });
  });
  it("treats empty and missing alike", () => {
    expect(changes({ d: null }, { d: undefined }).changed).toEqual([]);
  });
});
