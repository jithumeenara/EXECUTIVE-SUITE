import { describe, expect, it } from "vitest";
import { addMinutesImpact, extensionImpact } from "@/lib/extension-impact";

const next = { id: "b", title: "School day", start: new Date("2026-12-17T08:30:00Z") };
const gap = (slackMinutes: number | null, bufferMinutes = 15) => ({ toId: "b", slackMinutes, bufferMinutes });

describe("extension impact", () => {
  it("nothing after it: adding time touches nothing", () => {
    const i = extensionImpact(null, null);
    expect(i.kind).toBe("none");
    expect(addMinutesImpact(i, 60)).toEqual({ tone: "ok", lateBy: 0 });
  });

  it("travel to the next one not known: no promise either way", () => {
    const i = extensionImpact(gap(null), next);
    expect(i).toMatchObject({ kind: "unknown", next });
    expect(addMinutesImpact(i, 15)).toEqual({ tone: "unknown", lateBy: 0 });
  });

  it("within the spare time it stays fine, then the buffer goes, then the next one is late", () => {
    const i = extensionImpact(gap(20), next);
    expect(i).toMatchObject({ kind: "known", spare: 20, buffer: 15 });
    expect(addMinutesImpact(i, 15)).toEqual({ tone: "ok", lateBy: 0 });
    expect(addMinutesImpact(i, 20)).toEqual({ tone: "ok", lateBy: 0 });
    expect(addMinutesImpact(i, 30)).toEqual({ tone: "tight", lateBy: 0 });
    expect(addMinutesImpact(i, 35)).toEqual({ tone: "tight", lateBy: 0 });
    expect(addMinutesImpact(i, 45)).toEqual({ tone: "late", lateBy: 10 });
  });

  it("already short: every minute added is late", () => {
    const i = extensionImpact(gap(-25), next);
    expect(addMinutesImpact(i, 15)).toEqual({ tone: "late", lateBy: 25 });
  });

  it("a gap that belongs to another programme is not used", () => {
    expect(extensionImpact({ toId: "x", slackMinutes: 5, bufferMinutes: 15 }, next).kind).toBe("unknown");
  });
});
