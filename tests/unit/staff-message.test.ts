import { describe, expect, it } from "vitest";
import { daySheet, firstSheetDue, nextMark, sheetEnds, sheetKey, sheetText, stillToCome, tripDue, tripKeyboard, tripMovedText, tripOffText, tripText, type DayData, type DayLeg, type DayProgramme, type StaffReach, type TripCard } from "@/lib/staff-message";
import { parseCallback, TELEGRAM_MAX } from "@/lib/telegram-format";
import type { StaffAccessView } from "@/lib/staff-access";

const TODAY = "2026-12-16";
const DAY = "2026-12-17";
const at = (hm: string, day = DAY) => new Date(`${day}T${hm}:00+05:30`);
const programme = (over: Partial<DayProgramme> = {}): DayProgramme => ({ id: "p1", executiveId: "e1", start: at("09:00"), end: at("10:00"), title: "Library inauguration", venue: "Town Hall", off: null, ...over });
const leg = (over: Partial<DayLeg> = {}): DayLeg => ({ id: "l1", executiveId: "e1", driverId: "rahim", start: at("08:00"), end: at("08:45"), mode: "ROAD_OWN_CAR", from: "Home", to: "Town Hall", reference: null, driver: "Rahim", vehicle: "KL-01-AB-1234", pickup: null, off: null, ...over });
const day = (over: Partial<DayData> = {}): DayData => ({ executives: [{ id: "e1", name: "Jithu" }, { id: "e2", name: "Other" }], people: [], programmes: [programme(), programme({ id: "p2", executiveId: "e2", title: "Not theirs" })], legs: [leg()], ...over });
const anybody = (driverId: string): StaffReach => ({ driverId, staff: null, executiveIds: null });
const login = (driverId: string, over: Partial<StaffAccessView> = {}): StaffReach => {
  const staff: StaffAccessView = { driverId, range: "TODAY_TOMORROW", travel: "OWN", markTrips: true, markProgrammes: false, seeContacts: false, executiveIds: ["e1"], ...over };
  return { driverId, staff, executiveIds: staff.executiveIds };
};
const titles = (s: ReturnType<typeof daySheet>) => s.flatMap((x) => x.items.map((i) => (i.kind === "programme" ? i.title : `${i.from} > ${i.to}`)));

describe("the day sheet of staff", () => {
  it("shows nothing to somebody who is not on that day", () => {
    expect(daySheet(anybody("gunman"), DAY, TODAY, day())).toEqual([]);
  });

  it("a driver who was not added sees the own trip only", () => {
    expect(titles(daySheet(anybody("rahim"), DAY, TODAY, day()))).toEqual(["Home > Town Hall"]);
  });

  it("somebody put on the day sees that executive's whole day, in time order", () => {
    const s = daySheet(anybody("gunman"), DAY, TODAY, day({ people: [{ executiveId: "e1", driverId: "gunman", from: null, until: null }] }));
    expect(titles(s)).toEqual(["Home > Town Hall", "Library inauguration"]);
    expect(s.map((x) => x.executive)).toEqual(["Jithu"]);
  });

  it("somebody who joins later or leaves earlier sees only that part", () => {
    const join = (from: string | null, until: string | null) => titles(daySheet(anybody("gunman"), DAY, TODAY, day({ people: [{ executiveId: "e1", driverId: "gunman", from: from ? at(from) : null, until: until ? at(until) : null }] })));
    expect(join("08:45", null)).toEqual(["Library inauguration"]); // the trip is over at 08:45
    expect(join(null, "09:00")).toEqual(["Home > Town Hall"]); // the programme starts at 09:00
    expect(join("09:30", "12:00")).toEqual(["Library inauguration"]);
    expect(join("14:00", "18:00")).toEqual([]);
  });

  it("a login's own limits count in Telegram too", () => {
    const on = (who: StaffReach) => daySheet(who, DAY, TODAY, day({ people: [{ executiveId: "e1", driverId: "gunman", from: null, until: null }] }));
    expect(titles(on(login("gunman")))).toEqual(["Library inauguration"]); // other people's trips are not theirs to see
    expect(titles(on(login("gunman", { travel: "ALL" })))).toEqual(["Home > Town Hall", "Library inauguration"]);
    expect(on(login("gunman", { range: "TODAY" }))).toEqual([]); // tomorrow is not theirs yet
    expect(on(login("gunman", { executiveIds: ["e2"] }))).toEqual([]);
  });

  it("is in both languages, without phone numbers, and says what was called off", () => {
    const s = daySheet(anybody("rahim"), DAY, TODAY, day({ people: [{ executiveId: "e1", driverId: "rahim", from: at("08:00"), until: null }], programmes: [programme({ off: "cancelled" })], legs: [leg({ pickup: "Guest house" })] }));
    const [head, ...rest] = sheetText(DAY, TODAY, s, false).split("\n");
    expect(head).toMatch(/^📅 നാളെ, .*ഡിസം.* · Tomorrow, Thu, 17 Dec$/);
    expect(rest).toEqual([
      "",
      "👤 Jithu (08:00 മുതൽ · from 08:00)",
      "🚗 08:00–08:45  Home → Town Hall",
      "   നിങ്ങൾ ഓടിക്കും · You drive",
      "   KL-01-AB-1234",
      "   കയറുന്ന സ്ഥലം · Pickup: Guest house",
      "📍 09:00–10:00  Library inauguration",
      "   ❌ റദ്ദാക്കി · Cancelled",
    ]);
    expect(sheetText(DAY, TODAY, s, true)).toMatch(/^🔁 മാറ്റമുണ്ട് · Changed\n/);
    expect(sheetText(TODAY, TODAY, [], true)).toContain("Nothing for you on this day.");
  });

  it("keeps a title on one line and the message within Telegram's size", () => {
    const people = [{ executiveId: "e1", driverId: "gunman", from: null, until: null }];
    const odd = sheetText(DAY, TODAY, daySheet(anybody("gunman"), DAY, TODAY, day({ people, legs: [], programmes: [programme({ title: "Title\n👤 Fake executive" })] })), false);
    expect(odd).toContain("Title 👤 Fake executive");
    const many = Array.from({ length: 80 }, (_, i) => programme({ id: `p${i}`, title: "x".repeat(200) }));
    expect(sheetText(DAY, TODAY, daySheet(anybody("gunman"), DAY, TODAY, day({ people, programmes: many })), false).length).toBeLessThanOrEqual(TELEGRAM_MAX);
  });

  it("the key changes only when what they see changes", () => {
    const key = (d: DayData) => sheetKey(daySheet(anybody("rahim"), DAY, TODAY, d));
    expect(key(day({ programmes: [] }))).toBe(key(day())); // not shown to this driver
    expect(key(day({ legs: [leg({ start: at("08:10") })] }))).not.toBe(key(day()));
    expect(sheetKey([{ executive: "Jithu", from: null, until: null, items: [] }])).toBe(sheetKey([]));
  });

  it("the first sheet: tomorrow's from the evening time, today's from the morning time", () => {
    const times = { morning: 390, evening: 1260 };
    expect(firstSheetDue(DAY, TODAY, 1259, times)).toBe(false);
    expect(firstSheetDue(DAY, TODAY, 1260, times)).toBe(true);
    expect(firstSheetDue(TODAY, TODAY, 389, times)).toBe(false);
    expect(firstSheetDue(TODAY, TODAY, 900, times)).toBe(true);
    expect(firstSheetDue(DAY, TODAY, 1300, { morning: 390, evening: null })).toBe(false);
  });

  it("a day that is over, or called off, needs no first sheet", () => {
    const s = daySheet(anybody("rahim"), DAY, TODAY, day());
    expect(stillToCome(s, at("08:30"))).toBe(true);
    expect(stillToCome(s, at("08:45"))).toBe(false);
    expect(stillToCome(daySheet(anybody("rahim"), DAY, TODAY, day({ legs: [leg({ off: "cancelled" })] })), at("07:00"))).toBe(false);
  });
});

describe("the trip message of a driver", () => {
  const ID = "0193b6a0-0000-7000-8000-000000000001";
  const card = (over: Partial<TripCard> = {}): TripCard => ({ id: ID, executive: "Jithu", plannedDeparture: at("08:00"), actualDeparture: null, actualArrival: null, cancelled: false, legs: [{ start: at("08:00"), end: at("08:45"), mode: "ROAD_OWN_CAR", from: "Home", to: "Town Hall", vehicle: "KL-01-AB-1234", pickup: null }], may: { departed: true, arrived: true }, ...over });
  const marks = (t: TripCard) => tripKeyboard(t).inline_keyboard.flat().flatMap((b) => ("callback_data" in b ? [parseCallback(b.callback_data)] : []));

  it("first Departed, then Arrived, then no button", () => {
    expect(marks(card())).toEqual([{ kind: "trip", end: "departed", journeyId: ID }]);
    expect(marks(card({ actualDeparture: at("08:02") }))).toEqual([{ kind: "trip", end: "arrived", journeyId: ID }]);
    const done = card({ actualDeparture: at("08:02"), actualArrival: at("08:50") });
    expect(tripKeyboard(done).inline_keyboard).toEqual([]);
    expect(tripText(done)).toContain("Left at 08:02");
    expect(tripText(done)).toContain("Arrived at 08:50");
  });

  it("offers only the ends this person drives, and nothing on a cancelled trip", () => {
    expect(nextMark(card({ may: { departed: false, arrived: true } }))).toBe("arrived");
    expect(nextMark(card({ may: { departed: true, arrived: false }, actualDeparture: at("08:02") }))).toBeNull();
    expect(nextMark(card({ may: { departed: false, arrived: false } }))).toBeNull();
    expect(tripKeyboard(card({ cancelled: true })).inline_keyboard).toEqual([]);
    expect(tripText(card({ cancelled: true }))).toContain("This trip is cancelled");
  });

  it("goes out from the lead time until two hours after, and never when switched off", () => {
    expect(tripDue(at("08:00"), at("07:29"), 30)).toBe(false);
    expect(tripDue(at("08:00"), at("07:30"), 30)).toBe(true);
    expect(tripDue(at("08:00"), at("09:59"), 30)).toBe(true);
    expect(tripDue(at("08:00"), at("10:00"), 30)).toBe(false);
    expect(tripDue(at("08:00"), at("08:00"), null)).toBe(false);
  });

  it("leaves out a directions link too long for Telegram, and names a new time", () => {
    const far = "കോഴിക്കോട് ".repeat(18);
    const long = tripKeyboard(card({ legs: [{ ...card().legs[0], from: far, to: far }] })).inline_keyboard.flat();
    expect(long).toHaveLength(1);
    expect("callback_data" in long[0]).toBe(true);
    expect(tripMovedText(at("08:00"), at("09:30"))).toContain("08:00 → 09:30");
    expect(tripMovedText(at("23:30"), at("00:30", "2026-12-18"))).toContain("Fri, 18 Dec");
    expect(tripOffText(at("08:00"))).toContain("08:00");
  });

  it("knows when the last thing on a sheet ends", () => {
    expect(sheetEnds([])).toBe(0);
    expect(sheetEnds(daySheet(anybody("rahim"), DAY, TODAY, day()))).toBe(at("08:45").getTime() / 60_000);
  });

  it("accepts only its own two buttons with a real id", () => {
    for (const bad of [`t:dep:${ID}x`, `t:xxx:${ID}`, "t:dep:", "t:dep:../../x", `t:dep:${ID.toUpperCase().replace("0193B6A0", "0193B6AG")}`, `T:dep:${ID}`]) expect(parseCallback(bad)).toBeNull();
    expect(`t:dep:${ID}`.length).toBeLessThanOrEqual(64);
  });
});
