import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import type { DaySheetData, FundsReportData, ProgrammesReportData } from "@/lib/report-data";
import { answerStats } from "@/lib/report-stats";
import { answersSheets, daySheetSheets, fundsSheets, minutesWords, programmesSheets, safeCell } from "@/lib/report-sheets";
import { toXlsx } from "@/lib/xlsx";

describe("a cell that a spreadsheet could run", () => {
  it("gets a ' in front when it starts with = + - @ tab or return", () => {
    for (const s of ["=1+1", "+91 99", "-2", "@SUM(A1)", "\tx", "\rx"]) expect(safeCell(s), s).toBe(`'${s}`);
    for (const s of ["Visit", "a=b", "", "തിരുവനന്തപുരം"]) expect(safeCell(s), s).toBe(s);
    expect(safeCell(-5)).toBe(-5);
    expect(safeCell(null)).toBe(null);
  });
});

describe("minutes in words", () => {
  const w = en.reports;
  it("says under a minute, minutes and hours", () => {
    expect(minutesWords(null, w)).toBe("");
    expect(minutesWords(0.4, w)).toBe("under 1 min");
    expect(minutesWords(7.2, w)).toBe("7 min");
    expect(minutesWords(65, w)).toBe("1 hr 05 min");
    expect(minutesWords(65, ml.reports)).toBe("1 മണിക്കൂർ 05 മിനിറ്റ്");
  });
});

const day: DaySheetData = {
  day: "2026-12-25",
  truncated: false,
  programmes: [
    {
      id: "1",
      kind: "official",
      title: "=cmd|' /C calc'!A0",
      start: "10:00",
      reach: "10:15",
      place: "Kollam",
      status: "done",
      stored: "attended",
      trip: {
        driver: { id: "d", name: "Anil", role: "driver" },
        vehicle: "Innova (KL-02-AB-1234)",
        along: [{ id: "g", name: "Biju", role: "gunman" }],
        leaveAt: "09:00",
        km: 40,
        minutes: 60,
        left: "09:05",
        arrived: "09:58",
        legs: [{ mode: "flight", from: "Kochi", to: "Delhi", departs: { day: "2026-12-25", time: "06:00" }, arrives: { day: "2026-12-25", time: "09:00" }, carrier: "6E 2131", pickup: "Ravi" }],
      },
    },
  ],
  people: [
    { id: "d", name: "Anil", role: "driver", as: ["driver"] },
    { id: "g", name: "Biju", role: "gunman", as: ["along"] },
  ],
};

describe("the Excel sheets", () => {
  it("day sheet: protects a title that looks like a formula, shows travel and people", () => {
    const [list, travel, people] = daySheetSheets(day, en.reports, en);
    expect(list.rows[1][2]).toBe("'=cmd|' /C calc'!A0");
    expect(list.rows[1][5]).toBe("Attended");
    expect(list.rows[1][6]).toBe("Anil");
    expect(travel.rows[1]).toContain("6E 2131");
    expect(travel.rows[1]).toContain("Ravi");
    expect(people.rows.map((r) => r[0])).toEqual(["Name", "Anil", "Biju"]);
  });

  it("has the same sheets and header count in Malayalam, and a file that opens", () => {
    expect(daySheetSheets(day, ml.reports, ml).map((s) => s.rows[0].length)).toEqual(daySheetSheets(day, en.reports, en).map((s) => s.rows[0].length));
    const file = toXlsx(daySheetSheets(day, ml.reports, ml));
    expect(file.subarray(0, 2).toString()).toBe("PK");
  });

  it("programmes: counts, then the list", () => {
    const r: ProgrammesReportData = {
      stats: { total: 2, byBucket: { attended: 1, upcoming: 1, unmarked: 0, missed: 0, cancelled: 0, postponed: 0 }, byKind: [{ kind: "official", total: 2, attended: 1 }], places: 1, topPlaces: [{ name: "Kollam", attended: 1 }] },
      list: [{ day: "2026-12-01", start: "10:00", reach: null, title: "Visit", kind: "official", place: "Kollam", bucket: "attended" }],
      notListed: 3,
      capped: false,
    };
    const [stats, list] = programmesSheets(r, en.reports, en);
    expect(stats.rows[1]).toEqual(["Programmes", 2]);
    expect(list.rows[1]).toEqual(["01/12/2026", "10:00", "", "Visit", "Official", "Kollam", "Attended"]);
    expect(list.rows.at(-1)?.[0]).toBe("3 more are counted but not listed.");
    expect(JSON.stringify([stats, list])).not.toMatch(/private/i);
  });

  it("funds: rupees as numbers, an amount over a limit in its own column, never a minus figure", () => {
    const line = { limit: 100_000_00, used: 120_000_00, spent: 50_000_00, needed: 70_000_00, balance: -20_000_00 };
    const r: FundsReportData = { fy: 2026, all: null, funds: [{ id: "f", name: "Local area fund", covers: null, figures: line, categories: [{ name: "Health", works: 2, ...line, balance: 5_000_00 }], works: [{ name: "Stadium", category: "Sports", place: null, sanctioned: 100_000_00, spent: 0, stage: "Tender", state: "held" }], notListed: 0 }] };
    const [funds, cats, works] = fundsSheets(r, en.reports);
    expect(funds.rows[1]).toEqual(["Local area fund", 100000, 120000, 50000, 70000, null, 20000]);
    expect(cats.rows[1].slice(2)).toEqual([100000, 120000, 50000, 70000, 5000, null, 2]);
    expect(works.rows[1].slice(4)).toEqual([100000, 0, "Held too long · Tender"]);
    for (const row of [...funds.rows, ...cats.rows, ...works.rows]) for (const c of row) if (typeof c === "number") expect(c).toBeGreaterThanOrEqual(0);
  });

  it("answer times: words for the minutes", () => {
    const a = answerStats([{ kind: "leftYet", sentAt: new Date(0), answeredAt: new Date(7 * 60_000), answeredVia: "telegram", state: "answered", programmeId: null, todoId: null }], 1);
    const [sheet, byKind] = answersSheets(a, en.reports, en);
    expect(sheet.rows.find((r) => r[0] === "Usual time to answer")?.[1]).toBe("7 min");
    expect(byKind.rows[1]).toEqual(["Left yet?", 1, 1, "7 min"]);
  });
});

describe("what the reports may read", () => {
  const server = readFileSync(join(process.cwd(), "src", "server", "reports.ts"), "utf8");

  it("every programme query leaves private ones out in the database", () => {
    const queries = server.match(/prisma\.programme\.findMany\(/g) ?? [];
    const guarded = server.match(/\.\.\.NOT_PRIVATE/g) ?? [];
    expect(queries.length).toBeGreaterThanOrEqual(3);
    // The day sheet, the programme report and on time filter by NOT_PRIVATE; the answer times ask
    // which programmes are open: any other one (private, or gone) is left out.
    expect(guarded.length).toBe(4);
    expect(server).toMatch(/const NOT_PRIVATE = \{ kind: \{ not: PRIVATE_KIND \} \}/);
  });

  it("never reads a phone number or a ticket", () => {
    expect(server).not.toMatch(/phone|ticket|pnr|Sealed|openField|field-crypto/i);
  });

  it("has no finance words and no MP or MLA in either language's report words", () => {
    const text = JSON.stringify([en.reports, ml.reports]);
    expect(text).not.toMatch(/financ|advance|expense|receipt|statement|balance|\bMP\b|\bMLA\b/i);
  });
});
