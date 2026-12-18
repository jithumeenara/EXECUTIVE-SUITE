import { describe, expect, it } from "vitest";
import { sameSiteHref } from "@/lib/safe-href";

describe("sameSiteHref", () => {
  it("keeps a link on this site", () => {
    expect(sameSiteHref("/travel/abc#leg-1")).toBe("/travel/abc#leg-1");
  });
  it("refuses links that leave the site", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "", null, undefined, "/x\u007f"]) expect(sameSiteHref(bad)).toBeNull();
  });
});
