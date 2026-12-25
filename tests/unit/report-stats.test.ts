import { describe, expect, it } from "vitest";
import type { AlertRow, ProgrammeRow } from "@/lib/report-data";
import { answerMinutes, answerStats, asksAnswer, bucketOf, countable, dayBucket, isPrivateAlert, programmeStats, timeStats } from "@/lib/report-stats";

const NOW = new Date("2026-12-25T06:00:00Z");
const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

let n = 0;
const prog = (o: Partial<ProgrammeRow> = {}): ProgrammeRow => ({
  id: `p${++n}`,
  kind: "official",
  title: "Programme",
  status: "planned",
  invitation: null,
  startsAt: at(-3),
  endsAt: at(-2),
  placeId: null,
  placeName: null,
  ...o,
});

describe("programme report", () => {
  it("puts every programme in one line of the report; over and not marked is its own", () => {
    expect(bucketOf({ status: "planned", endsAt: at(-1) }, NOW)).toBe("unmarked");
    expect(bucketOf({ status: "planned", endsAt: at(1) }, NOW)).toBe("upcoming");
    expect(bucketOf({ status: "attended", endsAt: at(-1) }, NOW)).toBe("attended");
    expect(bucketOf({ status: "missed", endsAt: at(-1) }, NOW)).toBe("missed");
    expect(dayBucket({ stored: "planned", status: "ask" })).toBe("unmarked");
    expect(dayBucket({ stored: "planned", status: "next" })).toBe("upcoming");
    expect(dayBucket({ stored: "postponed", status: "put" })).toBe("postponed");
  });

  it("never counts a private programme, not even in the total or the type list", () => {
    const rows = [prog({ status: "attended" }), prog({ kind: "private", status: "attended", placeId: "x", placeName: "Secret place" }), prog({ kind: "private" })];
    const s = programmeStats(rows, NOW);
    expect(s.total).toBe(1);
    expect(s.byBucket.attended).toBe(1);
    expect(s.byKind.map((k) => k.kind)).not.toContain("private");
    expect(s.places).toBe(0);
    expect(JSON.stringify(s)).not.toContain("Secret");
  });

  it("leaves out invitations that are not decided or were declined", () => {
    expect(countable({ kind: "official", invitation: "open" })).toBe(false);
    expect(countable({ kind: "official", invitation: "declined" })).toBe(false);
    expect(countable({ kind: "official", invitation: "accepted" })).toBe(true);
    expect(programmeStats([prog({ invitation: "open" })], NOW).total).toBe(0);
  });

  it("counts by status and type, and places only from attended programmes", () => {
    const rows = [
      prog({ status: "attended", kind: "wedding", placeId: "a", placeName: "Kollam hall" }),
      prog({ status: "attended", kind: "wedding", placeId: "a", placeName: "Kollam hall" }),
      prog({ status: "attended", kind: "official", placeId: "b", placeName: "Adoor office" }),
      prog({ status: "cancelled", placeId: "c", placeName: "Never went" }),
      prog({ status: "planned", endsAt: at(2), startsAt: at(1) }),
      prog({ status: "planned" }),
      prog({ status: "postponed" }),
    ];
    const s = programmeStats(rows, NOW);
    expect(s.total).toBe(7);
    expect(s.byBucket).toEqual({ attended: 3, upcoming: 1, unmarked: 1, missed: 0, cancelled: 1, postponed: 1 });
    expect(s.byKind.find((k) => k.kind === "wedding")).toEqual({ kind: "wedding", total: 2, attended: 2 });
    expect(s.places).toBe(2);
    expect(s.topPlaces).toEqual([
      { name: "Kollam hall", attended: 2 },
      { name: "Adoor office", attended: 1 },
    ]);
  });

  it("is empty for no programmes", () => {
    const s = programmeStats([], NOW);
    expect(s.total).toBe(0);
    expect(s.topPlaces).toEqual([]);
    expect(Object.values(s.byBucket).every((v) => v === 0)).toBe(true);
  });
});

describe("answer times", () => {
  const row = (o: Partial<AlertRow> = {}): AlertRow => ({ kind: "leftYet", sentAt: at(0), answeredAt: null, answeredVia: null, state: "open", programmeId: null, todoId: null, ...o });
  const mins = (m: number) => new Date(at(0).getTime() + m * 60_000);

  it("knows which alerts ask for an answer", () => {
    for (const k of ["leftYet", "fileStuck", "fileStill", "lastDate", "workDone", "yearEnd", "onTheWay"]) expect(asksAnswer(k), k).toBe(true);
    for (const k of ["weekly", "daySheet", "fundUsed", "nonsense"]) expect(asksAnswer(k), k).toBe(false);
  });

  it("works out median, mean, fastest and slowest, and never a negative time", () => {
    expect(timeStats([])).toEqual({ count: 0, median: null, mean: null, fastest: null, slowest: null });
    expect(timeStats([1, 2, 9, 30])).toEqual({ count: 4, median: 5.5, mean: 10.5, fastest: 1, slowest: 30 });
    expect(answerMinutes({ sentAt: at(0), answeredAt: new Date(at(0).getTime() - 60_000) })).toBe(0);
  });

  it("counts sent, answered, waiting and closed; skips alerts that only tell or never went out", () => {
    const rows = [
      row({ answeredAt: mins(2), answeredVia: "telegram" }),
      row({ answeredAt: mins(40), answeredVia: "app" }),
      row({ kind: "fileStuck", answeredAt: mins(200), answeredVia: "telegram" }),
      row({ state: "open" }),
      row({ state: "closed" }),
      row({ sentAt: null }),
      row({ kind: "weekly", answeredAt: mins(1), answeredVia: "telegram" }),
    ];
    const a = answerStats(rows, 3);
    expect(a).toMatchObject({ sent: 5, answered: 3, waiting: 1, noAnswer: 1, notReached: 3 });
    expect(a.within).toEqual({ m5: 1, m30: 0, h2: 1, later: 1 });
    expect(a.time.median).toBe(40);
    expect(a.byWay).toEqual([
      { way: "telegram", answered: 2, median: 101 },
      { way: "app", answered: 1, median: 40 },
    ]);
    expect(a.byKind.map((k) => [k.kind, k.sent, k.answered])).toEqual([
      ["fileStuck", 1, 1],
      ["leftYet", 4, 2],
    ]);
  });

  it("is all zero without alerts", () => {
    expect(answerStats([], 0)).toMatchObject({ sent: 0, answered: 0, waiting: 0, notReached: 0, byKind: [] });
  });

  it("recognises an alert about a private programme, or a promise written on one", () => {
    const hidden = new Set(["secret"]);
    const todos = new Map<string, string | null>([["t1", "secret"], ["t2", "open"], ["t3", null]]);
    expect(isPrivateAlert({ programmeId: "secret", todoId: null }, hidden, todos)).toBe(true);
    expect(isPrivateAlert({ programmeId: null, todoId: "t1" }, hidden, todos)).toBe(true);
    expect(isPrivateAlert({ programmeId: "open", todoId: "t2" }, hidden, todos)).toBe(false);
    expect(isPrivateAlert({ programmeId: null, todoId: "t3" }, hidden, todos)).toBe(false);
    expect(isPrivateAlert({ programmeId: null, todoId: null }, hidden, todos)).toBe(false);
  });
});
