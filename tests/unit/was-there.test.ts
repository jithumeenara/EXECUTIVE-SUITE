import { describe, expect, it } from "vitest";
import { wasThere } from "@/lib/trip-rules";

const at = (t: string) => new Date(`${t}+05:30`);
const p = (x: Partial<Parameters<typeof wasThere>[0]> = {}) => ({ startsAt: at("2026-12-24T10:00"), reachAt: null, endsAt: at("2026-12-24T11:00"), overAt: null, arrivedAt: null, ...x });

describe("the marks say they attended", () => {
  it("nothing marked: it is asked", () => expect(wasThere(p(), at("2026-12-24T12:00"))).toBe(false));
  it("arrived: once it is over, not before", () => {
    const a = p({ arrivedAt: at("2026-12-24T09:50") });
    expect(wasThere(a, at("2026-12-24T10:59"))).toBe(false);
    expect(wasThere(a, at("2026-12-24T11:00"))).toBe(true);
  });
  it("left from there: at once, but never before it starts", () => {
    const a = p({ overAt: at("2026-12-24T08:30") });
    expect(wasThere(a, at("2026-12-24T09:00"))).toBe(false);
    expect(wasThere(a, at("2026-12-24T10:00"))).toBe(true);
  });
  it("a mark of the day it was moved from does not count", () => expect(wasThere(p({ arrivedAt: at("2026-12-23T10:00") }), at("2026-12-24T12:00"))).toBe(false));
});
