import { describe, expect, it } from "vitest";
import { alertWords } from "@/i18n/alert-messages";
import { SENT_KINDS, type SentKind } from "@/lib/alerts";
import { alertButtons, alertText, alertTitle, answeredLine, buttonData, lateLine, morningMessage, readButton, stageButtons, thanksLine, type Reader } from "@/lib/alert-text";
import type { Facts } from "@/lib/alert-due";

const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const evil = `<b>Road</b> & "x"\n<a href="https://bad.example">tap</a>`;
const LEG = { legId: ID, mode: "flight", carrier: evil, from: evil, to: evil, departs: "2026-12-18T05:30:00.000Z", arrives: "2026-12-18T08:40:00.000Z" };
const FACTS: Record<SentKind, Facts> = {
  fileStuck: { work: evil, stage: evil, officer: evil, days: 9 },
  fileStill: { work: evil, stage: evil, officer: null, days: 12 },
  lastDate: { work: evil, stage: evil, what: "stage", date: "2026-12-20" },
  fundUsed: { fund: evil, level: "80", percent: 83, left: 100000 },
  yearEnd: { fund: evil, left: 100000, days: 40 },
  workDone: { work: evil },
  weekly: { programmes: 3, waiting: 2, moving: 1, fund0: evil, left0: -500 },
  onTheWay: { day: "2026-12-18", more: 2, w0: ID, n0: evil, p0: evil, k0: 12.4, a0: true, m0: 50000000, x0: 100000, s0: evil, o0: evil, w1: ID, n1: "Road", p1: null, k1: 3, a1: false, m1: 100, x1: 0, s1: null, o1: null },
  leftYet: { title: evil, private: false, place: evil, startsAt: "2026-12-18T05:30:00.000Z", leaveBy: "2026-12-18T04:30:00.000Z", late: false, leg: null },
  arrivedYet: { title: evil, private: false, place: evil, startsAt: "2026-12-18T05:30:00.000Z", onTime: true },
  overYet: { title: evil, private: false, place: evil, startsAt: "2026-12-18T05:30:00.000Z" },
  runningLate: { programmeId: ID, title: evil, private: false, place: evil, startsAt: "2026-12-18T05:30:00.000Z", expected: "2026-12-18T05:55:00.000Z", late: 25, mark: "left", markAt: "2026-12-18T05:10:00.000Z", then0: evil, thenPrivate0: false, thenLate0: 10, then1: null, thenPrivate1: null, thenLate1: null },
  paperEnds: { paper: "other", label: evil, vehicle: evil, person: null, vehicleId: ID, personId: null, driverId: ID, date: "2027-01-10", level: 30 },
  journey: { what: "noRide", asked: false, ...LEG },
  journeyNow: { what: "leave", ...LEG, leaveBy: "2026-12-18T02:30:00.000Z", beBy: "2026-12-18T03:30:00.000Z" },
  landedYet: { ...LEG, driver: evil, wait: evil },
  followUp: { work: evil },
  greeting: { programmeId: ID, gc: "lateLeave", gn: 10, gat: "2026-12-18T05:30:00.000Z", gv: 1, gh: "sir", gw: evil, gwith: "" },
  promise: { text: evil, at: evil, on: "2026-12-10", programmeId: ID, private: false },
  taskDone: { text: evil, by: evil, at: evil, on: "2026-12-10", programmeId: ID, private: false },
  daySheet: { day: "2026-12-18", rows: JSON.stringify([{ start: "10:00", reach: "09:45", leave: "09:00", title: evil, place: evil }, { start: "14:00", reach: null, leave: null, title: null, place: null }]) },
};
const reader = (x: Partial<Reader> = {}): Reader => ({ honorific: null, name: evil, locale: "en", outside: false, ...x });
const today = "2026-12-18";

describe("messages", () => {
  for (const locale of ["en", "ml"] as const)
    for (const kind of SENT_KINDS)
      it(`${kind} (${locale}): typed text is escaped, no hole is left, buttons fit Telegram`, () => {
        const text = alertText(kind, FACTS[kind], reader({ locale }), today);
        expect(text.replace(/<b>[^<]*<\/b>/g, "")).not.toMatch(/</);
        expect(text).not.toMatch(/\{\w+\}|undefined|null|NaN/);
        for (const row of alertButtons(kind, ID, { workId: ID, fundId: ID, facts: FACTS[kind] }, reader({ locale }), "https://app.example"))
          for (const b of row) if ("callback_data" in b) {
            expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
            expect(readButton(b.callback_data)?.deliveryId).toBe(ID);
          }
      });

  const WHATS: Facts[] = [
    ...["noTicketOut", "noTicketBack", "weekend"].map((what) => ({ what, day: "2026-12-18", programmeId: ID })),
    ...["noRide", "rideSent", "checkin", "moved", "coming", "leaving", "off", "newTime", "leave", "miss"].map((what) => ({ what, ...LEG })),
    { what: "moved", now: "2026-12-21", ...LEG, mode: "train", carrier: null },
    { what: "noRide", asked: true, ...LEG },
    { what: "miss", ...LEG, mode: "train" },
  ];
  for (const locale of ["en", "ml"] as const)
    it(`flights and trains (${locale}): every message has its words, and "not needed" is for the office only`, () => {
      for (const f of WHATS) {
        const kind = ["newTime", "leave", "miss"].includes(String(f.what)) ? "journeyNow" : "journey";
        const text = alertText(kind, f, reader({ locale }), today);
        expect(text.replace(/<b>[^<]*<\/b>/g, "")).not.toMatch(/</);
        expect(text, String(f.what)).not.toMatch(/\{\w+\}|undefined|null|NaN|Invalid/);
        expect(text.split("\n")[1].length).toBeGreaterThan(5);
        const outside = alertButtons(kind, ID, { workId: null, fundId: null, facts: f }, reader({ locale, outside: true }), "https://app.example");
        expect(outside).toEqual([]);
        const codes = JSON.stringify(alertButtons(kind, ID, { workId: null, fundId: null, facts: f }, reader({ locale }), "https://app.example"));
        expect(codes.includes(':N"')).toBe(["noTicketOut", "noTicketBack", "weekend", "noRide", "moved"].includes(String(f.what)));
      }
    });
  it("landed: one tap answers, and the thanks say so", () => {
    const [[b]] = alertButtons("landedYet", ID, { workId: null, fundId: null, facts: FACTS.landedYet }, reader(), "https://a.example");
    expect(b.text).toBe("Landed");
    expect(readButton("callback_data" in b ? b.callback_data : "")?.pressed).toEqual({ type: "answer", answer: { type: "landed" } });
    const a = { state: "answered", answer: "landed", value: null, at: new Date("2026-12-18T08:50:00Z"), name: "Anu", facts: {}, unit: "minutes" as const };
    expect(answeredLine(a, "en")).toBe("✅ Anu: arrived at 2:20 PM");
    expect(answeredLine({ ...a, answer: "no", facts: { what: "weekend" } }, "en")).toBe("✅ Anu: they stay in Delhi");
    expect(answeredLine({ ...a, answer: "no", facts: { what: "noRide" } }, "en")).toBe("✅ Anu: not needed");
    expect(answeredLine({ ...a, answer: "no" }, "en")).toBe("✅ Anu: not now");
  });

  it("speaks to the member as Sir or Madam, to others by name", () => {
    expect(alertText("fileStuck", { ...FACTS.fileStuck, work: "Road" }, reader({ honorific: "sir", locale: "ml" }), today)).toContain("സാർ");
    expect(alertText("workDone", { work: "Road" }, reader({ honorific: "madam" }), today)).toContain("Madam,");
    expect(alertText("workDone", { work: "Road" }, reader({ name: "Anu" }), today)).toContain("Anu,");
  });

  it("arrived and left from there: a private one keeps its name and place too", () => {
    for (const k of ["arrivedYet", "overYet"] as const) {
      const f = { ...FACTS[k], private: true, title: "Family matter", place: "Clinic" };
      expect(alertText(k, f, reader({ name: "Anu" }), today)).not.toContain("Family matter");
      expect(alertText(k, f, reader({ name: "Anu", outside: true }), today)).not.toContain("Clinic");
    }
  });

  it("arrived: on time is offered only while it can be true, a time that was given is said", () => {
    const codes = (onTime: boolean) => JSON.stringify(alertButtons("arrivedYet", ID, { workId: null, fundId: null, facts: { ...FACTS.arrivedYet, onTime } }, reader(), "https://a.example"));
    expect(codes(true)).toContain(":D");
    expect(codes(false)).not.toContain(":D");
    const a = { state: "answered", answer: "arrived", value: null, unit: "minutes" as const, at: new Date("2026-12-18T06:30:00Z"), name: "Anu", facts: { markedAt: "2026-12-18T05:20:00.000Z" } };
    expect(answeredLine(a, "en")).toBe("✅ Anu: arrived at 10:50 AM");
  });

  it("a promise that ended: by its work, without one, or not possible with the reason", () => {
    const f = { text: "Bus", by: "Anu", at: null, on: null, programmeId: null, private: false };
    const said = (x: object) => alertText("taskDone", { ...f, ...x }, reader({ name: "Anu" }), today);
    expect(said({ how: "work" })).toContain("the work for this promise is finished");
    expect(said({ how: "done", note: "Called <b>him</b>" })).toContain("What was done: Called &lt;b&gt;him&lt;/b&gt;");
    expect(said({ how: "cannot", note: "The fund is used up" })).toContain("Cannot be done: Bus");
    expect(said({ how: "cannot", note: "The fund is used up" })).toContain("Reason: The fund is used up");
  });

  it("a paper: which vehicle, until when, and nothing but the page as a button", () => {
    const f = { paper: "insurance", label: null, vehicle: "Innova", person: null, vehicleId: ID, date: "2027-01-10", level: 30 };
    expect(alertText("paperEnds", f, reader({ name: "Anu" }), today)).toContain("Innova: Insurance ends on 10/01/2027");
    expect(JSON.stringify(alertButtons("paperEnds", ID, { workId: null, fundId: null, facts: f }, reader(), "https://a.example"))).toContain(`/settings/people/vehicle/${ID}`);
  });

  it("a private programme: no name, and for somebody without a login no place", () => {
    const f = { ...FACTS.leftYet, private: true, title: "Family matter", place: "Clinic" };
    expect(alertText("leftYet", f, reader({ name: "Anu" }), today)).not.toContain("Family matter");
    expect(alertText("leftYet", f, reader({ name: "Anu", outside: true }), today)).not.toContain("Clinic");
    expect(alertTitle("leftYet", f, { locale: "ml", outside: false })).not.toContain("Family matter");
  });

  it("running late: without a login only the own programme, and never when a private one was left", () => {
    const f = { ...FACTS.runningLate, title: "Own", place: "Hall", then0: "Secret next", thenPrivate0: false, mark: "over", causePrivate: true };
    const out = alertText("runningLate", f, reader({ name: "Anu", outside: true }), today);
    for (const x of ["Secret next", "10:40", "Then"]) expect(out).not.toContain(x);
    expect(out).toContain("Hall");
    const own = alertText("runningLate", f, reader({ name: "Anu" }), today);
    for (const x of ["Secret next", "10:40"]) expect(own).toContain(x);
    expect(alertText("runningLate", { ...f, causePrivate: false }, reader({ name: "Anu", outside: true }), today)).toContain("10:40");
  });

  it("task done: which programme, who, and a button to it; no name when the office did it", () => {
    const f = { text: "Books", by: "Biju", at: "Library day", on: "2026-12-10", programmeId: ID, private: false };
    const text = alertText("taskDone", f, reader({ name: "Anu" }), today);
    for (const x of ["Done: Books", "Library day, 10/12/2026", "Biju"]) expect(text).toContain(x);
    expect(alertText("taskDone", { ...f, by: null }, reader(), today)).toContain("The office");
    expect(JSON.stringify(alertButtons("taskDone", ID, { workId: null, fundId: null, facts: f }, reader(), "https://a.example"))).toContain(`/programmes/${ID}`);
  });

  it("no link into the app for somebody without a login, nor over plain http", () => {
    const urls = (r: Reader, app: string) => JSON.stringify(alertButtons("lastDate", ID, { workId: ID, fundId: null }, r, app)).includes("url");
    expect(urls(reader(), "https://a.example")).toBe(true);
    expect(urls(reader({ outside: true }), "https://a.example")).toBe(false);
    expect(urls(reader(), "http://localhost:3002")).toBe(false);
  });

  it("the morning message: the week first, a button for each other item", () => {
    const m = morningMessage([{ deliveryId: ID, kind: "workDone", facts: { work: "Road" } }, { deliveryId: ID, kind: "weekly", facts: FACTS.weekly }], reader({ name: "Anu" }), today);
    expect(m.text.indexOf("This week")).toBeLessThan(m.text.indexOf("1. "));
    expect(m.buttons).toHaveLength(1);
  });

  it("greets by the time of day: never \"good morning\" at night", () => {
    const two = [{ deliveryId: ID, kind: "workDone" as const, facts: { work: "Road" } }, { deliveryId: ID, kind: "workDone" as const, facts: { work: "Hall" } }];
    const at = (hm: string) => new Date(`2026-12-26T${hm}:00+05:30`);
    const text = (hm: string, locale: "en" | "ml") => morningMessage(two, reader({ name: "Anu", locale }), today, at(hm)).text;
    expect(text("08:00", "en")).toContain("good morning");
    expect(text("22:02", "en")).not.toContain("good morning");
    expect(text("22:02", "en")).toContain("good evening");
    expect(text("08:00", "ml")).toContain("സുപ്രഭാതം");
    for (const hm of ["13:00", "18:00", "22:02"]) expect(text(hm, "ml")).not.toContain("സുപ്രഭാതം");
    for (const kind of ["weekly", "daySheet"] as const) expect(alertText(kind, FACTS[kind], reader({ name: "Anu" }), today, at("22:02"))).not.toContain("good morning");
  });

  it("answers: who, what and until when", () => {
    const base = { state: "answered", at: new Date("2026-12-18T04:30:00Z"), name: "Anu <x>", facts: { until: "2026-12-21", movedTo: "Tender" } };
    const later = { ...base, answer: "later", value: 15, unit: "minutes" as const };
    expect(answeredLine(later, "en")).toBe("✅ Anu &lt;x&gt;: 15 min more. I will ask again at 10:15 AM.");
    expect(answeredLine({ ...base, answer: "later", value: 3, unit: "days" }, "en")).toContain("21/12/2026");
    expect(thanksLine({ ...base, answer: "moved", value: null, unit: "days" }, "en")).toContain("Tender");
    expect(lateLine("leftYet", later, reader({ name: "Biju" }))).toContain("15 min");
    expect(answeredLine({ ...later, state: "closed" }, "en")).toBe("This is settled.");
  });
});

describe("buttons that are not ours are refused", () => {
  for (const bad of [undefined, 5, "", "a:", `a:${ID}:L`, `a:${ID.replaceAll("-", "")}:L1`, `a:${ID.replaceAll("-", "")}:T`, `a:${ID.replaceAll("-", "")}:Tab`, `a:${ID.replaceAll("-", "")}:S12`, `a:${ID.replaceAll("-", "")}:L\n`, "x".repeat(500)])
    it(JSON.stringify(bad)?.slice(0, 60) ?? "undefined", () => expect(readButton(bad)).toBeNull());
  it("reads its own", () => {
    expect(readButton(buttonData(ID, "T15"))?.pressed).toEqual({ type: "answer", answer: { type: "later", value: 15 } });
    const [row] = stageButtons(ID, [{ id: ID, name: "Tender" }], "en");
    expect(readButton((row[0] as { callback_data: string }).callback_data)?.pressed).toEqual({ type: "stage", id8: ID.slice(-8) });
  });
});

describe("the words", () => {
  const texts = (tree: unknown, path = ""): [string, string][] => (typeof tree === "string" ? [[path, tree]] : Object.entries(tree as object).flatMap(([k, v]) => texts(v, `${path}.${k}`)));
  const en = new Map(texts(alertWords("en")));
  const ml = new Map(texts(alertWords("ml")));
  it("both languages have the same sentences with the same holes", () => {
    expect([...ml.keys()]).toEqual([...en.keys()]);
    const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
    for (const [k, v] of en) expect(holes(ml.get(k)!), k).toEqual(holes(v));
  });
  it("never say MP or MLA, nor words of the old money pages", () => {
    for (const [k, v] of [...en, ...ml]) {
      expect(v, k).not.toMatch(/\bM\.?P\b|\bM\.?L\.?A\b|എം\.?\s?പി|എം\.?\s?എൽ\.?\s?എ/);
      expect(v, k).not.toMatch(/financ|expense|receipt|ധനകാര്യ|അഡ്വാൻസ്|ബാലൻസ്/i);
    }
  });
});
