import { describe, expect, it } from "vitest";
import { executiveLabel } from "@/lib/executive-label";

describe("executiveLabel", () => {
  it("adds the designation after the name", () => {
    expect(executiveLabel({ name: "Jithu L R", designation: "MLA" })).toBe("Jithu L R, MLA");
  });
  it("is the name alone without a designation", () => {
    expect(executiveLabel({ name: "Jithu L R", designation: null })).toBe("Jithu L R");
    expect(executiveLabel({ name: " Jithu ", designation: "  " })).toBe("Jithu");
  });
  it("does not repeat a designation that is already in the name", () => {
    expect(executiveLabel({ name: "Jithu MLA", designation: "mla" })).toBe("Jithu MLA");
  });
});
