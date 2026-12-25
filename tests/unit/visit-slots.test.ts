import { describe, expect, it } from "vitest";
import { visitSlots, type SlotInput, type Stop } from "@/lib/visit-slots";

const t = (hhmm: string) => new Date(`2026-12-25T${hhmm}:00+05:30`);
const at = (latitude: number, longitude: number) => ({ latitude, longitude });
const KOLLAM = at(8.89, 76.61);
const KAYAMKULAM = at(9.17, 76.5);
const ALAPPUZHA = at(9.49, 76.33);
const stop = (title: string, due: string, until: string, point: Stop["point"], x: Partial<Stop> = {}): Stop => ({ title, due: t(due), until: t(until), point, hidden: false, legBefore: false, legAfter: false, ...x });
const ask = (x: Partial<SlotInput>) => visitSlots({ work: KAYAMKULAM, stops: [], from: null, now: t("06:00"), opens: t("07:00"), closes: t("21:00"), buffer: 15, ...x });

describe("where a stop at a work fits", () => {
  it("between two programmes, on the way, comes first, and leaves time to arrive", () => {
    const stops = [stop("A", "09:00", "10:00", KOLLAM), stop("B", "15:00", "16:00", ALAPPUZHA)];
    const [best, ...rest] = ask({ stops });
    expect([best.after, best.before]).toEqual(["A", "B"]);
    expect(best.start.getTime()).toBeGreaterThan(t("10:30").getTime());
    expect(best.start.getTime()).toBeLessThan(t("12:30").getTime());
    expect(rest.map((s) => s.extra).every((x) => x >= best.extra)).toBe(true);
  });
  it("no time between them: not offered there", () => {
    const stops = [stop("A", "09:00", "10:00", KOLLAM), stop("B", "12:00", "13:00", ALAPPUZHA)];
    expect(ask({ stops }).some((s) => s.after === "A" && s.before === "B")).toBe(false);
  });
  it("beside a private programme, a flight or a place not on the map nothing is said", () => {
    const b = stop("B", "18:00", "19:00", ALAPPUZHA);
    for (const x of [{ hidden: true }, { legAfter: true }, { point: null }]) {
      const slots = ask({ stops: [stop("A", "09:00", "10:00", KOLLAM, x), b] });
      expect(slots.some((s) => s.after === "A" || s.before === "A" && x !== undefined && "hidden" in x)).toBe(false);
      expect(JSON.stringify(slots)).not.toContain(`"after":"A"`);
    }
  });
  it("never in the past, never after nine in the evening, and nothing for an empty day", () => {
    const stops = [stop("A", "09:00", "10:00", KOLLAM)];
    expect(ask({ stops, now: t("14:00") }).every((s) => s.start > t("14:00") && s.after === "A")).toBe(true);
    expect(ask({ stops, now: t("20:00") })).toEqual([]);
    expect(ask({})).toEqual([]);
  });
});
