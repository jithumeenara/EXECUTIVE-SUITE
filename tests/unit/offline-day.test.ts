import { describe, expect, it } from "vitest";
import { istTodayKey, parseOfflineDay } from "@/lib/offline-day";

const copy = {
  v: 1,
  userId: "u1",
  dateKey: "2026-12-11",
  savedAt: "2026-12-11T03:00:00.000Z",
  executive: "Hon. Executive",
  items: [{ title: "Coastal safety review", start: "09:00", end: "10:00", venue: "Varkala", status: "Confirmed", cancelled: false, lateMinutes: 0, leaveBy: "09:45" }],
};

describe("offline day copy", () => {
  it("uses India time for today", () => {
    expect(istTodayKey(new Date("2026-12-10T19:00:00Z"))).toBe("2026-12-11"); // 00:30 IST
    expect(istTodayKey(new Date("2026-12-10T18:00:00Z"))).toBe("2026-12-10"); // 23:30 IST
  });

  it("is shown only on the day it was saved", () => {
    expect(parseOfflineDay(JSON.stringify(copy), "2026-12-11")?.items).toHaveLength(1);
    expect(parseOfflineDay(JSON.stringify(copy), "2026-12-12")).toBeNull();
  });

  it("ignores missing, broken or foreign data", () => {
    expect(parseOfflineDay(null, "2026-12-11")).toBeNull();
    expect(parseOfflineDay("{not json", "2026-12-11")).toBeNull();
    expect(parseOfflineDay(JSON.stringify({ ...copy, v: 2 }), "2026-12-11")).toBeNull();
    const odd = parseOfflineDay(JSON.stringify({ ...copy, items: [copy.items[0], { title: 5 }, null] }), "2026-12-11");
    expect(odd?.items).toHaveLength(1);
  });
});
