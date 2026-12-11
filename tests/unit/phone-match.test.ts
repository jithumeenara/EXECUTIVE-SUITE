import { describe, expect, it } from "vitest";
import { ownersOf, sharedKey, storedKey } from "@/lib/phone-match";

describe("storedKey (numbers typed in the app)", () => {
  it("gives an Indian mobile one key however it is written", () => {
    for (const v of ["+91 94470 12345", "919447012345", "094470 12345", "9447012345", "0091 9447012345", "94470-12345"]) expect(storedKey(v)).toBe("919447012345");
  });
  it("keeps a number typed with its country code whole", () => {
    expect(storedKey("+971 50 123 4567")).toBe("971501234567");
    expect(storedKey("+47 42 34 56 78")).toBeNull(); // 10 digits: too short to trust
  });
  it("never matches landlines, short or empty numbers", () => {
    expect(storedKey("0474 2345678")).toBeNull(); // Kollam landline
    expect(storedKey("2345678")).toBeNull();
    expect(storedKey("12345")).toBeNull();
    expect(storedKey("")).toBeNull();
    expect(storedKey(null)).toBeNull();
  });
});

describe("sharedKey (the number Telegram shares)", () => {
  it("is the full international number, with or without +", () => {
    expect(sharedKey("919447012345")).toBe("919447012345");
    expect(sharedKey("+91 94470 12345")).toBe("919447012345");
    expect(sharedKey("00971501234567")).toBe("971501234567");
  });
  it("refuses numbers without a country code", () => {
    expect(sharedKey("9447012345")).toBeNull();
    expect(sharedKey("09447012345")).toBeNull();
    expect(sharedKey(undefined)).toBeNull();
  });
});

describe("ownersOf", () => {
  const owners = [
    { kind: "user" as const, id: "u1", phone: "+91 94470 12345" },
    { kind: "driver" as const, id: "d1", phone: "98950 11111" },
    { kind: "driver" as const, id: "d2", phone: null },
    { kind: "driver" as const, id: "d4", phone: "0474 2345678" },
    { kind: "driver" as const, id: "d5", phone: "6591234567" },
  ];
  it("finds the one person with the shared number", () => {
    expect(ownersOf("919447012345", owners).map((o) => o.id)).toEqual(["u1"]);
    expect(ownersOf("+919895011111", owners).map((o) => o.id)).toEqual(["d1"]);
  });
  it("never lets a foreign number match an Indian one", () => {
    expect(ownersOf("4742345678", owners)).toEqual([]); // Norway vs a Kollam landline
    expect(ownersOf("+65 9123 4567", owners)).toEqual([]); // Singapore vs an Indian 659… mobile
    expect(ownersOf("+44 7911 123456", owners)).toEqual([]);
  });
  it("finds nobody for an unknown or unusable number, and both for a shared number", () => {
    expect(ownersOf("919000000000", owners)).toEqual([]);
    expect(ownersOf("123", owners)).toEqual([]);
    expect(ownersOf("919447012345", [...owners, { kind: "driver", id: "d3", phone: "09447012345" }]).map((o) => o.id)).toEqual(["u1", "d3"]);
  });
});
