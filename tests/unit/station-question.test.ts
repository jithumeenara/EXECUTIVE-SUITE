import { describe, expect, it } from "vitest";
import { STATION_VERBS, stationDelay, stationDue, stationEscalationDue, stationKeyboard, stationTag, stationText, stationMay } from "@/lib/station-question";
import { parseCallback } from "@/lib/telegram-format";

const at = (hhmm: string) => new Date(`2026-12-17T${hhmm}:00+05:30`);
const id = "0195f3a1-1c2d-7e3f-8a4b-5c6d7e8f9a0b";

describe("arrived at the station or airport?", () => {
  it("is asked from the expected arrival of a train or flight, for three hours, until somebody says it arrived", () => {
    const leg = { mode: "TRAIN", expectedArrive: at("10:40"), arrivedAt: null, cancelled: false };
    expect(stationDue(leg, at("10:39"))).toBe(false);
    expect(stationDue(leg, at("10:40"))).toBe(true);
    expect(stationDue(leg, at("13:39"))).toBe(true);
    expect(stationDue(leg, at("13:41"))).toBe(false);
    expect(stationDue({ ...leg, arrivedAt: at("10:41") }, at("10:45"))).toBe(false);
    expect(stationDue({ ...leg, cancelled: true }, at("10:45"))).toBe(false);
    expect(stationDue({ ...leg, mode: "ROAD_ARRANGED_CAR" }, at("10:45"))).toBe(false);
    expect(stationDue({ ...leg, mode: "FLIGHT" }, at("10:45"))).toBe(true);
  });

  it("the office is told when nobody answered within the set minutes", () => {
    const leg = { mode: "FLIGHT", expectedArrive: at("10:40"), arrivedAt: null, cancelled: false };
    expect(stationEscalationDue(leg, at("10:49"), 10)).toBe(false);
    expect(stationEscalationDue(leg, at("10:50"), 10)).toBe(true);
    expect(stationEscalationDue({ ...leg, arrivedAt: at("10:45") }, at("10:55"), 10)).toBe(false);
  });

  it("answers: arrived, not yet (+10), late +15 or +30", () => {
    expect(STATION_VERBS).toEqual(["in", "no", "l15", "l30"]);
    expect([stationDelay("in"), stationDelay("no"), stationDelay("l15"), stationDelay("l30")]).toEqual([0, 10, 15, 30]);
  });

  it("buttons carry the expected arrival they asked about, so only the first answer counts", () => {
    const tag = stationTag(at("10:40"));
    const kb = stationKeyboard(id, at("10:40"));
    const data = kb.inline_keyboard.flat().map((b) => b.callback_data);
    expect(data).toEqual([`s:in:${id}:${tag}`, `s:no:${id}:${tag}`, `s:l15:${id}:${tag}`, `s:l30:${id}:${tag}`]);
    for (const d of data) expect(d.length).toBeLessThanOrEqual(64);
    expect(parseCallback(data[2])).toEqual({ kind: "station", verb: "l15", segmentId: id, expected: at("10:40") });
    expect(parseCallback(`s:xx:${id}:${tag}`)).toBeNull();
    expect(parseCallback(`s:in:not-a-uuid:${tag}`)).toBeNull();
    expect(parseCallback(`s:in:${id}`)).toBeNull();
  });

  it("the question is in both languages and carries no phone, PNR or seat", () => {
    const text = stationText({ mode: "TRAIN", reference: "16301", toPlace: "Kozhikode", executive: "Jithu", expected: at("10:40"), late: 40 });
    expect(text).toContain("Kozhikode");
    expect(text).toContain("16301");
    expect(text).toContain("10:40");
    expect(text).toMatch(/എത്തി/);
    expect(text).toMatch(/Arrived\?/);
    expect(text).toMatch(/40 min late/);
    expect(text.split("\n")[0]).toBe("❓ <b>Kozhikode-ൽ എത്തിയോ? · Arrived?</b>");
    expect(stationText({ mode: "FLIGHT", reference: "6E <1>", toPlace: "R&D", executive: "A <b>", expected: at("10:40"), late: 0 })).not.toMatch(/<1>|R&D|A <b>/);
  });
});

describe("who may answer a station question", () => {
  const leg = { executiveId: "e1", pickupDrivers: ["rahim"], seenBy: null as string[] | null };
  const chat = (driverId: string) => ({ driverId, executiveIds: null, mayMark: true });
  it("the driver who picks up, or somebody with the executive then", () => {
    expect(stationMay(chat("rahim"), leg, new Set())).toBe(true);
    expect(stationMay(chat("gunman"), leg, new Set(["gunman"]))).toBe(true);
    expect(stationMay(chat("cook"), leg, new Set(["gunman"]))).toBe(false);
  });
  it("a trip to or from a private programme: only the staff given it, and the driver who picks up", () => {
    const secret = { ...leg, seenBy: ["cook"] };
    expect(stationMay(chat("gunman"), secret, new Set(["gunman"]))).toBe(false);
    expect(stationMay(chat("cook"), secret, new Set(["cook"]))).toBe(true);
    expect(stationMay(chat("rahim"), secret, new Set())).toBe(true);
  });
});
