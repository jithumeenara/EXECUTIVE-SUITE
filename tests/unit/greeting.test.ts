import { describe, expect, it } from "vitest";
import { alertWords } from "@/i18n/alert-messages";
import { alertButtons, alertText, greetText, type Reader } from "@/lib/alert-text";
import type { Facts } from "@/lib/alert-due";
import { sheetLines, type SheetRow } from "@/lib/day-sheet";
import { arrivedGreet, GREET_CASES, greetTime, isLateCase, leftGreet, mergesLate, tappedAt, variantOf, type GreetCase } from "@/lib/greeting";

const at = (hhmm: string) => new Date(`2027-01-11T${hhmm}:00+05:30`);
const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

describe("arrived", () => {
  const x: Omit<Parameters<typeof arrivedGreet>[0], "arrivedAt"> = { due: at("10:00"), plannedEnd: at("11:10"), nextLeave: at("12:00"), delayed: false };
  const of = (arrived: string, more: Partial<typeof x> = {}) => arrivedGreet({ ...x, ...more, arrivedAt: at(arrived) });
  it("under five minutes either way: nothing", () => {
    for (const t of ["09:56", "10:00", "10:04"]) expect(of(t)).toBeNull();
  });
  it("five minutes early or more is praised", () => {
    expect(of("09:55")).toMatchObject({ c: "early", n: 5 });
  });
  it("late with time for the next one", () => {
    expect(of("10:10")).toMatchObject({ c: "lateTime", n: 10 });
  });
  it("late and the next one affected: when to leave", () => {
    expect(of("10:10", { nextLeave: at("10:45") })).toEqual({ c: "lateLeave", n: 10, at: at("10:45") });
    expect(of("10:10", { delayed: true, nextLeave: at("11:30") })).toEqual({ c: "lateLeave", n: 10, at: at("11:30") });
  });
  it("the next can no longer be reached: a little quicker", () => {
    expect(of("10:10", { nextLeave: at("10:15") })).toMatchObject({ c: "lateHurry", at: null });
    expect(of("10:10", { nextLeave: null, delayed: true })).toMatchObject({ c: "lateHurry" });
  });
  it("no next one: only that it is no matter", () => {
    expect(of("10:10", { nextLeave: null })).toEqual({ c: "late", n: 10, at: null });
  });
});

describe("left", () => {
  const x = { due: at("10:00"), leaveBy: at("09:15"), minutes: 30 };
  const of = (left: string, more: Partial<{ leaveBy: Date | null; minutes: number | null }> = {}) => leftGreet({ ...x, ...more, leftAt: at(left) });
  it("in time: well done, with when they are there", () => {
    expect(of("09:10")).toEqual({ c: "leftOk", n: 0, at: at("09:40") });
    expect(of("09:19")).toMatchObject({ c: "leftOk" });
  });
  it("after the time to leave but still there in time: nothing", () => {
    expect(of("09:25")).toBeNull();
  });
  it("late for the next one", () => {
    expect(of("09:40")).toEqual({ c: "leftLate", n: 10, at: at("10:10") });
  });
  it("travel or time to leave not known: nothing", () => {
    expect(of("09:40", { leaveBy: null })).toBeNull();
    expect(of("09:40", { minutes: null })).toBeNull();
  });
});

describe("when it is told", () => {
  const mark = at("10:00");
  it("two minutes after the tap, never for a time filled in later", () => {
    expect(greetTime(at("10:00"), mark, at("10:01"))).toBe("wait");
    expect(greetTime(at("10:00"), mark, at("10:02"))).toBe("now");
    expect(greetTime(at("10:16"), mark, at("10:20"))).toBe("old");
    expect(greetTime(at("10:00"), mark, at("10:20"))).toBe("old");
  });
  it("the tap is read from the history, the newest for this very time", () => {
    const rows = [
      { entityId: "p", action: "trip.arrived", after: { at: mark.toISOString() }, createdAt: at("10:01") },
      { entityId: "p", action: "trip.times", after: { arrived: mark.toISOString() }, createdAt: at("10:05") },
      { entityId: "q", action: "trip.arrived", after: { at: mark.toISOString() }, createdAt: at("10:09") },
    ];
    expect(tappedAt(rows, "p", "arrived", mark)).toEqual(at("10:05"));
    expect(tappedAt(rows, "p", "left", mark)).toBeNull();
  });
  it("the same programme gets the same wording", () => {
    expect(variantOf(`${ID}:early`)).toBe(variantOf(`${ID}:early`));
  });
  it("only a late one that says something of the next is merged with running late", () => {
    expect(GREET_CASES.filter(mergesLate)).toEqual(["lateLeave", "lateHurry", "leftLate"]);
    expect(GREET_CASES.filter((c) => !isLateCase(c))).toEqual(["early", "leftOk"]);
  });
});

const facts = (gc: GreetCase, more: Facts = {}): Facts => ({ programmeId: ID, gc, gn: 10, gat: at("18:10").toISOString(), gv: 0, gh: "sir", gw: "Library <day>", gwith: "along-1", ...more });
const reader = (x: Partial<Reader> = {}): Reader => ({ honorific: null, name: "Anu", locale: "en", outside: false, id: "x", ...x });
const member = reader({ honorific: "sir" });
const leader = reader({ leader: true });
const along = reader({ name: "Biju", id: "along-1" });

describe("the words", () => {
  it("the member is sir, the leader and the people along are called by name", () => {
    const f = facts("lateLeave");
    expect(alertText("greeting", f, member, "2027-01-11")).toBe("⏰ Sir, 10 min late. Leave at 6:10 PM and we are in time for the next one.");
    expect(greetText(f, leader)).toEqual(["⏰ Anu, sir reached Library &lt;day&gt; 10 min late. Leaving at 6:10 PM keeps the next one on time.", "📞 You will call sir or the people with them to remind, won't you?"]);
    expect(greetText(f, along)![1]).toBe("🙏 You will remind sir, won't you?");
    // The leader who also goes along reads one message, the leader's.
    expect(greetText(f, { ...leader, id: "along-1" })![1]).toContain("call sir");
    // Anybody else reads the usual message.
    expect(greetText(f, reader())).toBeNull();
  });
  it("praise asks nobody to remind, and is not for the people along", () => {
    expect(greetText(facts("early"), leader)).toHaveLength(1);
    expect(greetText(facts("leftOk"), along)).toBeNull();
  });
  it("madam", () => {
    expect(greetText(facts("late", { gh: "madam" }), along)![0]).toContain("Biju, madam reached");
  });
  for (const locale of ["en", "ml"] as const)
    it(`${locale}: every case and wording is filled, without "sir" for the leader and without a number`, () => {
      const g = alertWords(locale).greet;
      for (const c of GREET_CASES)
        for (const gv of [0, 1, 2]) {
          for (const r of [member, leader, along]) {
            const lines = greetText(facts(c, { gv, gw: "Call 9847012345" }), { ...r, locale });
            if (!lines) continue;
            const text = lines.join("\n");
            expect(text).not.toMatch(/\{\w+\}|undefined|null|NaN|9847012345/);
            // Spoken to by name, never as sir.
            if (r !== member) expect(text).toContain(r.name);
            expect(lines.length).toBeLessThanOrEqual(2);
          }
          expect(g.member[c].length).toBeGreaterThan(1);
        }
      for (const list of Object.values(g.office)) for (const s of list) expect(s.startsWith("{to},")).toBe(true);
    });
  it("the leader's button opens the programme, where the call buttons are", () => {
    const s = { workId: null, fundId: null, facts: facts("late") };
    expect(JSON.stringify(alertButtons("greeting", ID, s, leader, "https://a.example"))).toContain(`/programmes/${ID}`);
    expect(alertButtons("greeting", ID, s, member, "https://a.example")).toEqual([]);
    expect(alertButtons("greeting", ID, s, { ...leader, outside: true }, "https://a.example")).toEqual([]);
  });
  it("running late carries it for those it is worded for; others read the usual words", () => {
    const f: Facts = { ...facts("leftLate"), title: "Hall", private: false, place: "Hall", startsAt: at("10:00").toISOString(), expected: at("10:20").toISOString(), late: 20, mark: "left", markAt: at("09:40").toISOString() };
    expect(alertText("runningLate", f, member, "2027-01-11")).toContain("about 10 min late for the next one");
    expect(alertText("runningLate", f, reader(), "2027-01-11")).toContain("About 20 min late");
  });
});

describe("the day's schedule on Telegram", () => {
  const row = (x: Partial<SheetRow> = {}): SheetRow => ({ start: "10:00", reach: null, leave: null, title: "A <b>", place: "Kollam & more", ...x });
  it("one fact a line, a line between programmes, the title bold and escaped", () => {
    expect(sheetLines([row({ leave: "09:00" }), row({ start: "14:00", title: "Meet", place: null })], "en", false)).toEqual(["🕒 10:00 AM · <b>A &lt;b&gt;</b>", "📍 Kollam &amp; more", "🚗 leave by 9:00 AM", "┈┈┈┈┈┈┈┈", "🕒 2:00 PM · <b>Meet</b>"]);
  });
  it("too many for one message: cut between programmes, never inside one", () => {
    const text = sheetLines(Array.from({ length: 30 }, () => row({ title: "x".repeat(200), place: "y".repeat(200), reach: "09:00", leave: "08:00" })), "ml", false).join("\n");
    expect(text.length).toBeLessThan(3600);
    expect(text.match(/<b>/g)!.length).toBe(text.match(/<\/b>/g)!.length);
    expect(text).toContain(alertWords("ml").sheet.rest);
  });
});
