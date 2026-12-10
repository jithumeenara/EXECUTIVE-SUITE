import { describe, expect, it } from "vitest";
import { formatDuration, istDateKey, istDayRange, parseDateKey, parseISTDateTime, toInputDateTime } from "@/lib/time";

describe("IST time helpers", () => {
  it("parses IST input into UTC", () => {
    expect(parseISTDateTime("2026-12-10T09:00")?.toISOString()).toBe("2026-12-10T03:30:00.000Z");
  });

  it("round-trips through the input format", () => {
    const d = parseISTDateTime("2026-12-31T23:45")!;
    expect(toInputDateTime(d)).toBe("2026-12-31T23:45");
    expect(istDateKey(d)).toBe("2026-12-31");
  });

  it("rejects invalid dates", () => {
    expect(parseISTDateTime("2026-02-31T10:00")).toBeNull();
    expect(parseISTDateTime("2026-12-10 10:00")).toBeNull();
    expect(parseISTDateTime("2026-12-10T24:00")).toBeNull();
    expect(parseDateKey("2026-13-01")).toBeNull();
  });

  it("builds the UTC range of an IST day", () => {
    const { start, end } = istDayRange("2026-12-10");
    expect(start.toISOString()).toBe("2026-12-09T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-10T18:30:00.000Z");
  });

  it("formats durations", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(65)).toBe("1 h 05 min");
    expect(formatDuration(540)).toBe("9 h");
    expect(formatDuration(-15)).toBe("-15 min");
  });
});
