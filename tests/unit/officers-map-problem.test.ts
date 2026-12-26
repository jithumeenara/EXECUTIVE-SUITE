import { describe, expect, it } from "vitest";
import { googleName, googleWhy, serverWhy } from "@/lib/map-problem";
import { officerNames, officerPicks, officersOf } from "@/lib/officers";

describe("the officers of a stage", () => {
  it("reads the list, and the one officer of an older move", () => {
    const a = { name: "A" };
    const b = { name: "B" };
    expect(officersOf({ officer: a, officers: [] })).toEqual([a]);
    expect(officerNames({ officer: a, officers: [{ officer: a }, { officer: b }] })).toBe("A, B");
    expect(officerNames({ officer: null, officers: [] })).toBeNull();
  });
  it("takes the ticked ones once each and the new ones that have a word in them", () => {
    const f = new FormData();
    for (const v of ["1", "2", "1", ""]) f.append("officerId", v);
    for (const [n, d, p] of [["Rema", "AE", "9400000000"], ["", "", ""], ["", "Clerk", ""]]) {
      f.append("newOfficerName", n);
      f.append("newOfficerPost", d);
      f.append("newOfficerPhone", p);
    }
    expect(officerPicks(f)).toEqual({ ids: ["1", "2"], fresh: [{ name: "Rema", designation: "AE", phone: "9400000000" }, { name: "", designation: "Clerk", phone: "" }] });
  });
});

describe("why Google refused the server's key", () => {
  it("tells the reasons apart, by Google's own reason codes", () => {
    const body = (reason: string) => JSON.stringify({ error: { status: "PERMISSION_DENIED", details: [{ reason }] } });
    expect(serverWhy(403, body("SERVICE_DISABLED"))).toBe("api");
    expect(serverWhy(403, body("API_KEY_SERVICE_BLOCKED"))).toBe("api");
    expect(serverWhy(403, body("API_KEY_HTTP_REFERRER_BLOCKED"))).toBe("address");
    expect(serverWhy(403, body("API_KEY_IP_ADDRESS_BLOCKED"))).toBe("address");
    expect(serverWhy(403, body("BILLING_DISABLED"))).toBe("billing");
    expect(serverWhy(400, body("API_KEY_INVALID"))).toBe("wrong");
    expect(serverWhy(429, "")).toBe("over");
    expect(serverWhy(403, "")).toBe("other");
  });
});

describe("why Google did not draw the map", () => {
  it("knows Google's names and shows nothing else as one", () => {
    expect(googleWhy("RefererNotAllowedMapError")).toBe("referer");
    expect(googleWhy("ApiNotActivatedMapError")).toBe("api");
    expect(googleWhy("slow")).toBe("net");
    expect(googleWhy("toString")).toBe("other");
    expect(googleName("RefererNotAllowedMapError")).toBe("RefererNotAllowedMapError");
    expect(googleName("<b>x</b>Error")).toBe("");
  });
});
