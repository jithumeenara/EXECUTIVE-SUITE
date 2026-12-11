import { describe, expect, it } from "vitest";
import { beforeItsDay, dayOpensAt, recordableFrom, tooEarly, tooEarlyMessage } from "@/lib/programme-timing";

// Friday 11 Dec 2026, 14:00 IST.
const NOW = new Date("2026-12-11T08:30:00Z");
const ist = (s: string) => new Date(`${s}+05:30`);

describe("recording what happened only on the programme's day", () => {
  it("the day opens at 00:00 IST, whatever the time of the programme", () => {
    expect(dayOpensAt(ist("2026-12-12T10:30:00")).toISOString()).toBe(ist("2026-12-12T00:00:00").toISOString());
    expect(dayOpensAt(ist("2026-12-12T00:15:00")).toISOString()).toBe(ist("2026-12-12T00:00:00").toISOString());
  });

  it("today's programme can be marked early (set for 15:00, met at 14:00); tomorrow's cannot", () => {
    expect(beforeItsDay(ist("2026-12-11T15:00:00"), NOW)).toBe(false);
    expect(beforeItsDay(ist("2026-12-11T23:59:00"), NOW)).toBe(false);
    expect(beforeItsDay(ist("2026-12-12T00:30:00"), NOW)).toBe(true);
    expect(beforeItsDay(ist("2026-12-12T10:30:00"), NOW)).toBe(true);
    // Past days stay open (recorded afterwards).
    expect(beforeItsDay(ist("2026-12-10T09:00:00"), NOW)).toBe(false);
  });

  it("only en route, started, completed and running over are held back; planning is always allowed", () => {
    const tomorrow = ist("2026-12-12T10:30:00");
    for (const to of ["EN_ROUTE", "ONGOING", "COMPLETED", "RUNNING_OVER"] as const) expect(tooEarlyMessage(to, tomorrow, NOW)).toContain("only on that day");
    for (const to of ["DRAFT", "PLANNED", "CONFIRMED", "CANCELLED", "POSTPONED"] as const) expect(tooEarlyMessage(to, tomorrow, NOW)).toBeNull();
    expect(tooEarlyMessage("COMPLETED", ist("2026-12-11T15:00:00"), NOW)).toBeNull();
    expect(tooEarlyMessage("ONGOING", tomorrow, NOW)).toContain("Saturday");
  });

  it("en route opens up to 6 hours before a programme just after midnight, never earlier than that", () => {
    const night = ist("2026-12-12T00:30:00");
    expect(recordableFrom("EN_ROUTE", night)?.toISOString()).toBe(ist("2026-12-11T18:30:00").toISOString());
    expect(tooEarly("EN_ROUTE", night, ist("2026-12-11T23:40:00"))).toBe(false);
    expect(tooEarly("EN_ROUTE", night, ist("2026-12-11T18:00:00"))).toBe(true);
    expect(tooEarlyMessage("EN_ROUTE", night, ist("2026-12-11T18:00:00"))).toContain("from 18:30 the evening before");
    // Started and completed still wait for the day itself.
    expect(tooEarly("ONGOING", night, ist("2026-12-11T23:40:00"))).toBe(true);
    // A morning programme: the day start is earlier than 6 hours before, so the day start counts.
    expect(recordableFrom("EN_ROUTE", ist("2026-12-12T10:30:00"))?.toISOString()).toBe(ist("2026-12-12T00:00:00").toISOString());
    expect(recordableFrom("CONFIRMED", night)).toBeNull();
  });
});
