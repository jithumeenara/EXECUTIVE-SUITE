import { describe, expect, it } from "vitest";
import { readButton, whenButtons } from "@/lib/alert-text";
import { hoursOf, sittingDays } from "@/lib/sitting-days";
import { lateMark } from "@/lib/trip-rules";

const at = (hhmm: string) => new Date(`2027-01-11T${hhmm}:00+05:30`);
const p = { startsAt: at("11:00"), reachAt: null, endsAt: at("13:00"), status: "planned" };

describe("tapped late (DECISIONS 78)", () => {
  it("in time, and up to five minutes after it, is one tap", () => {
    expect(lateMark("left", null, p, at("10:00"), at("09:40"))).toBeNull();
    expect(lateMark("left", null, p, at("10:00"), at("10:05"))).toBeNull();
    expect(lateMark("arrived", null, p, null, at("11:05"))).toBeNull();
  });
  it("later it is asked, with the time it should have been", () => {
    expect(lateMark("left", null, p, at("10:00"), at("10:06"))).toEqual({ onTime: at("10:00") });
    expect(lateMark("arrived", null, p, at("10:00"), at("11:06"))).toEqual({ onTime: at("11:00") });
  });
  it("without a travel time only now or another time, and only after the time to be there", () => {
    expect(lateMark("left", null, p, null, at("10:50"))).toBeNull();
    expect(lateMark("left", null, p, null, at("11:10"))).toEqual({ onTime: null });
  });
  it("they left after they had to be there: on time is not offered", () => {
    expect(lateMark("arrived", { departedAt: at("11:20"), arrivedAt: null }, p, null, at("11:40"))).toEqual({ onTime: null });
  });
  it("what may not be marked is not asked about", () => {
    expect(lateMark("left", { departedAt: at("10:00"), arrivedAt: null }, p, at("10:00"), at("10:30"))).toBeNull();
    expect(lateMark("left", null, { ...p, status: "cancelled" }, at("10:00"), at("10:30"))).toBeNull();
  });
  it("Telegram buttons carry the time that was shown, within 64 bytes", () => {
    const id = "0190a0b0-c0d0-7000-8000-0123456789ab";
    const rows = whenButtons(id, "left", "10:00", id, "ml").flat() as { text: string; callback_data: string }[];
    for (const b of rows) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
    expect(rows.map((b) => readButton(b.callback_data)?.pressed)).toEqual([
      { type: "answer", answer: { type: "left", at: { clock: "10:00" } } },
      { type: "answer", answer: { type: "left", at: "now" } },
      { type: "clock" },
      { type: "back" },
    ]);
    expect(readButton(`a:${id.replaceAll("-", "")}:E2560`)).toBeNull();
    expect(readButton(`a:${id.replaceAll("-", "")}:E`)).toBeNull();
  });
});

describe("hours of each sitting day (DECISIONS 79)", () => {
  const days = sittingDays("2027-01-08", "2027-01-12", true);
  const read = (o: Record<string, string>) => (k: string) => o[k] ?? null;
  it("leaves out the weekend, and nothing for a wrong span", () => {
    expect(days).toEqual(["2027-01-08", "2027-01-11", "2027-01-12"]);
    expect(sittingDays("2027-01-09", "2027-01-09", true)).toEqual(["2027-01-09"]);
    expect(sittingDays("2027-01-09", "2027-01-08", true)).toEqual([]);
    expect(sittingDays("2027-01-01", "2028-01-01", false)).toEqual([]);
    expect(sittingDays("", "x", false)).toEqual([]);
  });
  it("own hours count for their day only", () => {
    const r = hoursOf(days, read({ time: "11:00", end: "18:00", "time-2027-01-11": "14:00", "end-2027-01-11": "20:00", "time-2027-02-01": "bad" }));
    expect(r.ok && [...r.hours.values()]).toEqual([{ start: "11:00", end: "18:00" }, { start: "14:00", end: "20:00" }, { start: "11:00", end: "18:00" }]);
  });
  it("says which field of which day is wrong", () => {
    expect(hoursOf(days, read({ time: "11:00", end: "18:00", "time-2027-01-11": "14:00", "end-2027-01-11": "13:00" }))).toEqual({ ok: false, say: "endFirst", fields: ["end-2027-01-11"] });
    expect(hoursOf(days, read({ time: "11:00", end: "18:00", "time-2027-01-11": "14:00" }))).toEqual({ ok: false, say: "timeMissing", fields: ["end-2027-01-11"] });
    expect(hoursOf(days, read({ time: "11:00", end: "" }))).toEqual({ ok: false, say: "timeMissing", fields: ["end"] });
  });
});
